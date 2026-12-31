package service

import (
	"context"
	"fmt"
	"log/slog"
	"regexp"
	"sort"
	"strings"
	"sync"
	"time"

	"portsim/api/internal/analytics"
	"portsim/api/internal/etf"
	"portsim/api/internal/market"
	"portsim/api/internal/model"
	"portsim/api/internal/store"
)

type Service struct {
	Store       *store.Store
	Yahoo       *market.Yahoo
	ETF         *etf.Client
	Composition CompositionResolver
	Logger      *slog.Logger
}

type SearchItem struct {
	Symbol       string `json:"symbol"`
	Name         string `json:"name"`
	Kind         string `json:"kind"`
	Exchange     string `json:"exchange,omitempty"`
	ISIN         string `json:"isin,omitempty"`
	Source       string `json:"source"` // local, yahoo or justetf
	InstrumentID string `json:"instrumentId,omitempty"`
	Currency     string `json:"currency,omitempty"`
}

var isinPattern = regexp.MustCompile(`^[A-Z]{2}[A-Z0-9]{9}[0-9]$`)

// justETF listing priority for resolving an ISIN to tradable listings. Euro-area
// exchanges come first because most Portsim portfolios use a EUR base currency.
func listingPriority(code string) int {
	switch strings.ToLower(code) {
	case "xetr":
		return 0
	case "xams":
		return 1
	case "xfra":
		return 2
	case "xmil":
		return 3
	case "xpar":
		return 3
	case "xstu":
		return 4
	case "xswx":
		return 5
	case "xlon":
		return 6
	default:
		return 20
	}
}

type AddInstrumentRequest struct {
	Symbol string `json:"symbol"`
	Kind   string `json:"kind"`
	ISIN   string `json:"isin"`
	Name   string `json:"name"`
}

// Search instruments in the local catalogue, Yahoo Finance, and — for ISIN
// queries — justETF, which resolves an ISIN to exchange listings and provides
// the fund name. ISIN searches therefore find UCITS ETFs even when Yahoo's
// symbol search is sparse, and selecting one attaches the ISIN so composition
// loads automatically.
func (s *Service) Search(ctx context.Context, query string) ([]SearchItem, []string, error) {
	q := strings.TrimSpace(query)
	upper := strings.ToUpper(q)
	isinQuery := isinPattern.MatchString(upper)
	lookup := q
	if isinQuery {
		lookup = upper
	}

	out := make([]SearchItem, 0)
	warnings := make([]string, 0)
	local, err := s.Store.ListInstruments(ctx, lookup, lookup != "")
	if err != nil {
		return nil, nil, err
	}
	seenProvider := map[string]bool{}
	localSymbols := map[string]bool{}
	for _, in := range local {
		if in.Provider != "" && in.ProviderSymbol != "" {
			seenProvider[strings.ToUpper(in.Provider+"|"+in.ProviderSymbol)] = true
		}
		if in.Kind != "cash" {
			localSymbols[strings.ToUpper(in.Symbol)] = true
		}
		out = append(out, SearchItem{
			Symbol: in.Symbol, Name: in.Name, Kind: in.Kind, Exchange: in.Exchange, ISIN: in.ISIN,
			Source: "local", InstrumentID: in.ID, Currency: in.Currency,
		})
	}
	if lookup == "" {
		return out, warnings, nil
	}

	yahooBySymbol := map[string]int{}
	resolvedOther := false
	remote, yahooErr := s.Yahoo.Search(ctx, lookup)
	if yahooErr != nil {
		warnings = append(warnings, "Yahoo symbol search is unavailable right now: "+yahooErr.Error())
	} else {
		for _, r := range remote {
			sym := strings.ToUpper(r.Symbol)
			key := "YAHOO|" + sym
			if seenProvider[key] || localSymbols[sym] {
				continue
			}
			if _, exists := yahooBySymbol[sym]; exists {
				continue
			}
			item := SearchItem{Symbol: r.Symbol, Name: r.Name, Kind: r.Kind, Exchange: r.Exchange, ISIN: r.ISIN, Source: "yahoo"}
			if isinQuery && (r.Kind == "etf" || r.Kind == "other") {
				// Yahoo does not return the ISIN in search results; attach the
				// queried one so the chosen listing still loads justETF composition
				// (ETF) or keeps its ISIN metadata (other, e.g. ETCs).
				item.ISIN = lookup
			}
			if r.Kind == "other" {
				resolvedOther = true
			}
			out = append(out, item)
			yahooBySymbol[sym] = len(out) - 1
		}
	}

	// justETF resolves ETFs to exchange listings. Products typed as "other"
	// (e.g. gold ETCs) are already resolved by the Yahoo search above and have
	// no justETF fund composition, so skip the lookup and its ETF-specific warning.
	if isinQuery && !resolvedOther {
		profile, profileErr := s.ETF.Profile(ctx, lookup)
		if profileErr != nil {
			if len(out) == 0 {
				warnings = append(warnings, "justETF ISIN lookup failed: "+profileErr.Error())
			}
		} else {
			listings := append([]etf.Listing(nil), profile.Listings...)
			sort.SliceStable(listings, func(i, j int) bool {
				return listingPriority(listings[i].Code) < listingPriority(listings[j].Code)
			})
			resolvedETF := 0
			for _, listing := range listings {
				sym := strings.ToUpper(strings.TrimSpace(listing.Reuters))
				if sym == "" {
					continue
				}
				if idx, ok := yahooBySymbol[sym]; ok {
					if out[idx].Kind == "etf" {
						out[idx].ISIN = lookup
						resolvedETF++
					}
					continue
				}
				if localSymbols[sym] || seenProvider["YAHOO|"+sym] {
					continue
				}
				now := time.Now().UTC()
				chart, chartErr := s.Yahoo.Chart(ctx, sym, now.AddDate(0, 0, -10), now.AddDate(0, 0, 1))
				if chartErr != nil || chart.Kind != "etf" {
					continue
				}
				name := profile.Name
				if name == "" {
					name = chart.Name
				}
				exchange := listing.Exchange
				out = append(out, SearchItem{
					Symbol: sym, Name: name, Kind: "etf", Exchange: exchange, ISIN: lookup,
					Source: "justetf", Currency: chart.Currency,
				})
				yahooBySymbol[sym] = len(out) - 1
				resolvedETF++
				if resolvedETF >= 4 {
					break
				}
			}
			if resolvedETF == 0 && yahooErr == nil {
				warnings = append(warnings, fmt.Sprintf("justETF found %q for %s but no Yahoo-tradeable listing could be resolved.", profile.Name, lookup))
			}
		}
	}
	return out, warnings, nil
}

// AddInstrument resolves a symbol with Yahoo, stores daily history, FX series,
// direct-stock profile data and ETF composition. For ETFs without an ISIN it
// first tries to resolve one from justETF using the ticker and fund name.
func (s *Service) AddInstrument(ctx context.Context, req AddInstrumentRequest) (*model.Instrument, []string, error) {
	symbol := strings.ToUpper(strings.TrimSpace(req.Symbol))
	if symbol == "" {
		return nil, nil, bad("ticker or symbol is required")
	}
	kind := strings.ToLower(strings.TrimSpace(req.Kind))
	if kind != "stock" && kind != "etf" && kind != "other" {
		kind = ""
	}
	isin := strings.ToUpper(strings.TrimSpace(req.ISIN))
	if isin != "" && !isValidISIN(isin) {
		return nil, nil, bad("ISIN must be a valid 12-character ISIN (format and check digit)")
	}
	existing, err := s.Store.FindInstrumentByProviderSymbol(ctx, "yahoo", symbol)
	if err != nil {
		return nil, nil, err
	}
	if existing != nil {
		return s.attachToExisting(ctx, existing, isin)
	}
	now := time.Now().UTC()
	chart, err := s.Yahoo.Chart(ctx, symbol, now.AddDate(-20, 0, 0), now.AddDate(0, 0, 1))
	if err != nil {
		return nil, nil, bad("Could not load market data for %s: %v", symbol, err)
	}
	if kind == "" {
		kind = chart.Kind
	}
	if kind == "" {
		kind = "stock"
	}
	name := strings.TrimSpace(req.Name)
	if name == "" {
		name = chart.Name
	}
	warnings := make([]string, 0)
	if kind == "etf" && isin == "" {
		isin, warnings = s.resolveISINForAdd(ctx, symbol, name, warnings)
	}
	in := model.Instrument{
		Kind: kind, Symbol: symbol, Name: name, ISIN: isin, Exchange: chart.Exchange, Currency: chart.Currency,
		Provider: "yahoo", ProviderSymbol: symbol, CompanyKey: analytics.CompanyKey(name),
	}
	inserted, err := s.Store.InsertInstrument(ctx, in)
	if err != nil {
		// A concurrent add may have won the unique constraint; return that row.
		if existing, e := s.Store.FindInstrumentByProviderSymbol(ctx, "yahoo", symbol); e == nil && existing != nil {
			return s.attachToExisting(ctx, existing, isin)
		}
		return nil, nil, err
	}
	if err := s.Store.UpsertBars(ctx, inserted.ID, chart.Bars, "yahoo"); err != nil {
		return nil, nil, err
	}
	warnings = append(warnings, s.ingestSupplementary(ctx, &inserted, chart)...)
	fresh, err := s.Store.GetInstrument(ctx, inserted.ID)
	if err != nil {
		return nil, nil, err
	}
	return fresh, warnings, nil
}

// attachToExisting handles re-adding a ticker. When the existing row has no
// ISIN and the request (or justETF ticker lookup) supplies one, the ISIN is
// attached and composition is loaded instead of silently returning early.
func (s *Service) attachToExisting(ctx context.Context, existing *model.Instrument, requestedISIN string) (*model.Instrument, []string, error) {
	warnings := make([]string, 0)
	switch {
	case requestedISIN != "" && existing.ISIN == "":
		result, err := s.UpdateInstrumentISIN(ctx, existing.ID, requestedISIN, false)
		if err != nil {
			return nil, nil, err
		}
		return &result.Instrument, append(warnings, result.Warnings...), nil
	case requestedISIN != "" && !strings.EqualFold(existing.ISIN, requestedISIN):
		warnings = append(warnings, fmt.Sprintf("%s already exists with ISIN %s. Use Edit on the Data page to change it.", existing.Symbol, existing.ISIN))
	case existing.Kind == "etf" && existing.ISIN == "":
		resolved, err := s.resolveETFISIN(ctx, existing.Symbol, existing.Name)
		if err != nil {
			warnings = append(warnings, fmt.Sprintf("justETF ISIN lookup for %s failed: %v", existing.Symbol, err))
		} else if resolved != nil {
			result, err := s.UpdateInstrumentISIN(ctx, existing.ID, resolved.ISIN, false)
			if err != nil {
				return nil, nil, err
			}
			return &result.Instrument, append(warnings, result.Warnings...), nil
		}
	}
	return existing, warnings, nil
}

func (s *Service) resolveISINForAdd(ctx context.Context, symbol, name string, warnings []string) (string, []string) {
	profile, err := s.resolveETFISIN(ctx, symbol, name)
	if err != nil {
		warnings = append(warnings, fmt.Sprintf("justETF ISIN lookup for %s failed: %v", symbol, err))
	}
	if profile != nil {
		return strings.ToUpper(profile.ISIN), warnings
	}
	return "", warnings
}

// ingestSupplementary fetches FX, stock profile and ETF composition. Errors are
// warnings because the price history is still useful without them.
func (s *Service) ingestSupplementary(ctx context.Context, in *model.Instrument, chart *market.ChartResult) []string {
	warnings := make([]string, 0)
	if fxWarnings := s.ensureFX(ctx, in.Currency); len(fxWarnings) > 0 {
		warnings = append(warnings, fxWarnings...)
	}
	if in.Kind == "stock" {
		profile, err := s.Yahoo.Profile(ctx, in.ProviderSymbol)
		if err != nil {
			warnings = append(warnings, fmt.Sprintf("Stock profile unavailable for %s: %v", in.Symbol, err))
		} else {
			in.Country = profile.Country
			if profile.Country != "" {
				in.Region = analytics.RegionForCountry(profile.Country)
			}
			in.Sector = profile.Sector
			in.CompanyKey = analytics.CompanyKey(in.Name)
			if err := s.Store.UpdateInstrumentProfile(ctx, *in); err != nil {
				warnings = append(warnings, fmt.Sprintf("Could not save profile for %s: %v", in.Symbol, err))
			}
		}
	}
	if in.Kind == "etf" {
		warnings = append(warnings, s.refreshComposition(ctx, in)...)
	}
	return warnings
}

// ensureFX makes sure FX history exists between local currency and every
// supported analysis base currency. Rates are stored as base units per 1 quote unit.
func (s *Service) ensureFX(ctx context.Context, local string) []string {
	warnings := make([]string, 0)
	if !isSupportedCurrency(local) {
		return []string{fmt.Sprintf("Currency %s is not in the supported conversion set.", local)}
	}
	for _, baseCurrency := range SupportedCurrencies {
		if baseCurrency == local {
			continue
		}
		has, err := s.Store.HasFX(ctx, baseCurrency, local)
		if err != nil {
			warnings = append(warnings, fmt.Sprintf("FX check failed for %s/%s: %v", baseCurrency, local, err))
			continue
		}
		if has {
			continue
		}
		// Yahoo symbol EURUSD=X is USD per 1 EUR.
		symbol := baseCurrency + local + "=X"
		now := time.Now().UTC()
		chart, err := s.Yahoo.Chart(ctx, symbol, now.AddDate(-20, 0, 0), now.AddDate(0, 0, 1))
		if err != nil {
			warnings = append(warnings, fmt.Sprintf("FX history %s unavailable: %v", symbol, err))
			continue
		}
		direct := make([]model.FXRate, 0, len(chart.Bars))
		reverse := make([]model.FXRate, 0, len(chart.Bars))
		for _, b := range chart.Bars {
			price := b.Close
			if price <= 0 {
				price = b.AdjClose
			}
			if price <= 0 {
				continue
			}
			// baseCurrency per 1 local, and local per 1 baseCurrency.
			direct = append(direct, model.FXRate{Date: b.Date, Rate: 1 / price})
			reverse = append(reverse, model.FXRate{Date: b.Date, Rate: price})
		}
		if len(direct) == 0 {
			warnings = append(warnings, fmt.Sprintf("FX history %s returned no usable rates.", symbol))
			continue
		}
		if err := s.Store.UpsertFXRates(ctx, baseCurrency, local, direct, "yahoo"); err != nil {
			warnings = append(warnings, fmt.Sprintf("Could not store FX rates %s/%s: %v", baseCurrency, local, err))
		}
		if err := s.Store.UpsertFXRates(ctx, local, baseCurrency, reverse, "yahoo"); err != nil {
			warnings = append(warnings, fmt.Sprintf("Could not store FX rates %s/%s: %v", local, baseCurrency, err))
		}
	}
	return warnings
}

// DeleteInstrument removes an unused instrument and all of its stored market
// data (price history, ETF composition snapshots). Cash lines and instruments
// still referenced by a portfolio holding or rebalance target are protected.
func (s *Service) DeleteInstrument(ctx context.Context, id string) error {
	in, err := s.Store.GetInstrument(ctx, id)
	if err != nil {
		return err
	}
	if in.Kind == "cash" {
		return bad("Cash lines are created automatically and cannot be deleted.")
	}
	names, err := s.Store.InstrumentUsage(ctx, id)
	if err != nil {
		return err
	}
	if len(names) > 0 {
		return &ConflictError{Message: fmt.Sprintf(
			"%s is still used by %s. Remove it from those portfolios (including any rebalance targets) before deleting it.",
			in.Symbol, strings.Join(names, ", "),
		)}
	}
	return s.Store.DeleteInstrument(ctx, id)
}

// RefreshInstrument re-fetches prices, FX (missing pairs), profile and composition.
func (s *Service) RefreshInstrument(ctx context.Context, id string) ([]string, error) {
	in, err := s.Store.GetInstrument(ctx, id)
	if err != nil {
		return nil, err
	}
	if in.Kind == "cash" {
		return nil, nil
	}
	now := time.Now().UTC()
	chart, err := s.Yahoo.Chart(ctx, in.ProviderSymbol, now.AddDate(-20, 0, 0), now.AddDate(0, 0, 1))
	if err != nil {
		return nil, err
	}
	if err := s.Store.UpsertBars(ctx, in.ID, chart.Bars, "yahoo"); err != nil {
		return nil, err
	}
	if in.Name == "" || in.Name == in.Symbol {
		in.Name = chart.Name
	}
	warnings := make([]string, 0)
	if in.Kind == "etf" && in.ISIN == "" {
		profile, resolveErr := s.resolveETFISIN(ctx, in.Symbol, in.Name)
		if resolveErr != nil {
			warnings = append(warnings, fmt.Sprintf("justETF ISIN lookup for %s failed: %v", in.Symbol, resolveErr))
		} else if profile != nil {
			if err := s.Store.UpdateInstrumentISIN(ctx, in.ID, profile.ISIN); err != nil {
				warnings = append(warnings, fmt.Sprintf("Could not save resolved ISIN for %s: %v", in.Symbol, err))
			} else {
				in.ISIN = strings.ToUpper(profile.ISIN)
			}
		}
	}
	warnings = append(warnings, s.ingestSupplementary(ctx, in, chart)...)
	return warnings, nil
}

// RefreshAll refreshes every non-cash instrument with a small worker pool so a
// full refresh of issuer holdings and price history does not exceed HTTP or
// proxy request timeouts. Results keep the catalogue order; failures are
// collected as warnings.
func (s *Service) RefreshAll(ctx context.Context) ([]string, error) {
	instruments, err := s.Store.ListInstruments(ctx, "", false)
	if err != nil {
		return nil, err
	}
	type result struct {
		idx      int
		warnings []string
		err      error
	}
	const workers = 5
	results := make([]result, len(instruments))
	jobs := make(chan int)
	var wg sync.WaitGroup
	for w := 0; w < workers; w++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for i := range jobs {
				in := instruments[i]
				if in.Kind == "cash" {
					results[i] = result{idx: i}
					continue
				}
				if ctx.Err() != nil {
					results[i] = result{idx: i, err: ctx.Err()}
					continue
				}
				warnings, err := s.RefreshInstrument(ctx, in.ID)
				results[i] = result{idx: i, warnings: warnings, err: err}
			}
		}()
	}
	for i := range instruments {
		jobs <- i
	}
	close(jobs)
	wg.Wait()

	warnings := make([]string, 0)
	for i := range instruments {
		in := instruments[i]
		if in.Kind == "cash" {
			continue
		}
		r := results[i]
		if r.err != nil {
			warnings = append(warnings, fmt.Sprintf("%s: %v", in.Symbol, r.err))
			continue
		}
		warnings = append(warnings, r.warnings...)
	}
	return warnings, nil
}

type DataStatusItem struct {
	Instrument        model.Instrument `json:"instrument"`
	BarCount          int              `json:"barCount"`
	FirstDate         string           `json:"firstDate"`
	LastDate          string           `json:"lastDate"`
	LastFetched       *time.Time       `json:"lastFetched,omitempty"`
	SnapshotDate      string           `json:"snapshotDate,omitempty"`
	SnapshotSource    string           `json:"snapshotSource,omitempty"`
	SnapshotCoverage  float64          `json:"snapshotCoverage,omitempty"`
	HoldingsComplete  bool             `json:"holdingsComplete,omitempty"`
	SnapshotFetched   *time.Time       `json:"snapshotFetched,omitempty"`
	CompositionStatus string           `json:"compositionStatus,omitempty"`
}

type DataStatusResponse struct {
	Instruments []DataStatusItem `json:"instruments"`
	Warnings    []string         `json:"warnings"`
}

func (s *Service) DataStatus(ctx context.Context) (DataStatusResponse, error) {
	stats, err := s.Store.DataStatus(ctx)
	if err != nil {
		return DataStatusResponse{}, err
	}
	resp := DataStatusResponse{Instruments: make([]DataStatusItem, 0, len(stats)), Warnings: make([]string, 0)}
	for _, st := range stats {
		item := DataStatusItem{
			Instrument: st.Instrument, BarCount: st.BarCount, FirstDate: st.FirstDate, LastDate: st.LastDate,
			LastFetched: st.LastFetched, SnapshotDate: st.SnapshotDate, SnapshotSource: st.SnapshotSource,
			SnapshotCoverage: st.SnapshotCoverage, HoldingsComplete: st.SnapshotComplete, SnapshotFetched: st.SnapshotFetched,
		}
		if st.Instrument.Kind == "etf" {
			switch {
			case st.SnapshotDate != "":
				item.CompositionStatus = "loaded"
			case st.Instrument.ISIN == "":
				item.CompositionStatus = "missing_isin"
				resp.Warnings = append(resp.Warnings, fmt.Sprintf("%s has no ISIN, so justETF composition was not loaded. Use Edit on the row to add an ISIN.", st.Instrument.Symbol))
			default:
				item.CompositionStatus = "not_loaded"
				resp.Warnings = append(resp.Warnings, fmt.Sprintf("%s has an ISIN (%s) but no composition snapshot. Refresh the instrument or check the ISIN.", st.Instrument.Symbol, st.Instrument.ISIN))
			}
		}
		if st.Instrument.Kind != "cash" && st.BarCount == 0 {
			resp.Warnings = append(resp.Warnings, fmt.Sprintf("%s has no price history.", st.Instrument.Symbol))
		}
		resp.Instruments = append(resp.Instruments, item)
	}
	sort.SliceStable(resp.Instruments, func(i, j int) bool {
		if resp.Instruments[i].Instrument.Kind != resp.Instruments[j].Instrument.Kind {
			return resp.Instruments[i].Instrument.Kind < resp.Instruments[j].Instrument.Kind
		}
		return resp.Instruments[i].Instrument.Symbol < resp.Instruments[j].Instrument.Symbol
	})
	return resp, nil
}
