package service

import (
	"context"
	"fmt"
	"math"
	"regexp"
	"strings"
	"unicode/utf8"

	"portsim/api/internal/etf"
	"portsim/api/internal/model"
)

// ISINMatch describes whether the justETF fund profile behind an ISIN looks
// like the same fund as the stored instrument (ticker/listing and fund name).
type ISINMatch struct {
	Matched       bool    `json:"matched"`
	TickerMatched bool    `json:"tickerMatched"`
	NameScore     float64 `json:"nameScore"`
	Basis         string  `json:"basis,omitempty"`
}

type ISINCheckResult struct {
	InstrumentID string       `json:"instrumentId"`
	ISIN         string       `json:"isin"`
	Valid        bool         `json:"valid"`
	Found        bool         `json:"found"`
	Profile      *etf.Profile `json:"profile,omitempty"`
	Match        ISINMatch    `json:"match"`
	Message      string       `json:"message,omitempty"`
	Error        string       `json:"error,omitempty"`
}

type ISINUpdateResult struct {
	Instrument model.Instrument `json:"instrument"`
	Warnings   []string         `json:"warnings"`
	Check      ISINCheckResult  `json:"check"`
}

var (
	isinCharsRe     = regexp.MustCompile(`^[A-Z]{2}[A-Z0-9]{9}[0-9]$`)
	nonAlnumNameRe  = regexp.MustCompile(`[^a-z0-9]+`)
	genericFundWord = map[string]bool{
		"etf": true, "etfs": true, "ucits": true, "fund": true, "funds": true,
		"the": true, "of": true, "and": true, "share": true, "shares": true,
		"class": true, "plc": true, "acc": true, "accumulating": true,
		"dist": true, "distributing": true, "usd": true, "eur": true,
		"gbp": true, "chf": true, "jpy": true,
	}
)

// isValidISIN validates both the 12-character structure and the ISO 6166
// check digit (Luhn over the letter-expanded digits).
func isValidISIN(isin string) bool {
	if !isinCharsRe.MatchString(isin) {
		return false
	}
	digits := make([]int, 0, 24)
	for i := 0; i < len(isin); i++ {
		ch := isin[i]
		switch {
		case ch >= '0' && ch <= '9':
			digits = append(digits, int(ch-'0'))
		case ch >= 'A' && ch <= 'Z':
			v := int(ch-'A') + 10
			digits = append(digits, v/10, v%10)
		default:
			return false
		}
	}
	sum := 0
	for i := len(digits) - 1; i >= 0; i-- {
		d := digits[i]
		if (len(digits)-1-i)%2 == 1 {
			d *= 2
			if d > 9 {
				d -= 9
			}
		}
		sum += d
	}
	return sum%10 == 0
}

func baseTicker(symbol string) string {
	s := strings.ToUpper(strings.TrimSpace(symbol))
	if i := strings.Index(s, "."); i > 0 {
		return s[:i]
	}
	return s
}

func symbolKeys(symbols ...string) map[string]bool {
	keys := map[string]bool{}
	for _, raw := range symbols {
		s := strings.ToUpper(strings.TrimSpace(raw))
		if s == "" {
			continue
		}
		keys[s] = true
		if base := baseTicker(s); base != "" {
			keys[base] = true
		}
	}
	return keys
}

func instrumentSymbolKeys(in *model.Instrument) map[string]bool {
	return symbolKeys(in.Symbol, in.ProviderSymbol)
}

func profileSymbolKeys(p *etf.Profile) map[string]bool {
	symbols := []string{p.Ticker}
	for _, l := range p.Listings {
		symbols = append(symbols, l.Ticker, l.Reuters)
	}
	return symbolKeys(symbols...)
}

func nameTokens(name string) map[string]bool {
	parts := nonAlnumNameRe.Split(strings.ToLower(name), -1)
	out := map[string]bool{}
	for _, p := range parts {
		if p == "" || utf8.RuneCountInString(p) <= 1 || genericFundWord[p] {
			continue
		}
		out[p] = true
	}
	return out
}

// nameSimilarity is the share of meaningful name tokens in the shorter fund
// name that also appear in the other. It tolerates provider wording
// differences such as "(Acc)" suffixes and currency mentions.
func nameSimilarity(a, b string) float64 {
	ta, tb := nameTokens(a), nameTokens(b)
	if len(ta) == 0 || len(tb) == 0 {
		return 0
	}
	shared := 0
	for token := range ta {
		if tb[token] {
			shared++
		}
	}
	denom := len(ta)
	if len(tb) < denom {
		denom = len(tb)
	}
	return float64(shared) / float64(denom)
}

// assessISINMatch guards against ticker collisions (for example a US ETF that
// shares a ticker with a UCITS fund on a different exchange) by requiring the
// names to be reasonably similar as well as a ticker/listing match.
func assessISINMatch(in *model.Instrument, p *etf.Profile) ISINMatch {
	tickerKeys := instrumentSymbolKeys(in)
	profileKeys := profileSymbolKeys(p)
	tickerMatched := false
	for key := range tickerKeys {
		if profileKeys[key] {
			tickerMatched = true
			break
		}
	}
	rawScore := nameSimilarity(in.Name, p.Name)
	score := math.Round(rawScore*100) / 100
	m := ISINMatch{TickerMatched: tickerMatched, NameScore: score}
	nameEmpty := strings.TrimSpace(in.Name) == ""
	if tickerMatched && (nameEmpty || rawScore >= 0.25) {
		m.Matched = true
		if nameEmpty || rawScore < 0.5 {
			m.Basis = "ticker"
		} else {
			m.Basis = "ticker and name"
		}
	}
	return m
}

func describeISINMatch(in *model.Instrument, p *etf.Profile, m ISINMatch) string {
	label := strings.TrimSpace(p.Name)
	if label == "" {
		label = p.ISIN
	}
	if p.Ticker != "" {
		label += " (" + p.Ticker + ")"
	}
	if m.Matched {
		return fmt.Sprintf("Matches justETF fund %q.", label)
	}
	return fmt.Sprintf("justETF lists this ISIN as %q, which doesn't match %s (%s).", label, in.Name, in.Symbol)
}

func (s *Service) checkISINForInstrument(ctx context.Context, in *model.Instrument, isin string) ISINCheckResult {
	isin = strings.ToUpper(strings.TrimSpace(isin))
	res := ISINCheckResult{InstrumentID: in.ID, ISIN: isin}
	if isin == "" {
		res.Error = "Enter an ISIN."
		return res
	}
	if !isValidISIN(isin) {
		res.Error = "ISIN must be a valid 12-character ISIN (format and check digit)."
		return res
	}
	res.Valid = true
	if in.Kind != "etf" {
		res.Message = "ISIN is valid. justETF composition lookup applies to ETFs."
		return res
	}
	profile, err := s.ETF.Profile(ctx, isin)
	if err != nil {
		res.Error = fmt.Sprintf("justETF could not verify this ISIN: %v", err)
		res.Message = "Could not verify this ISIN on justETF."
		return res
	}
	res.Found = true
	res.Profile = profile
	res.Match = assessISINMatch(in, profile)
	res.Message = describeISINMatch(in, profile, res.Match)
	return res
}

// CheckInstrumentISIN validates an ISIN and compares the justETF fund profile
// against the stored instrument without changing anything.
func (s *Service) CheckInstrumentISIN(ctx context.Context, id, isin string) (ISINCheckResult, error) {
	in, err := s.Store.GetInstrument(ctx, id)
	if err != nil {
		return ISINCheckResult{}, err
	}
	return s.checkISINForInstrument(ctx, in, isin), nil
}

// UpdateInstrumentISIN stores an ISIN on an instrument and, for ETFs, loads the
// justETF composition. A justETF name/ticker mismatch is rejected unless
// confirmMismatch is set (the UI asks the user after showing the check result).
func (s *Service) UpdateInstrumentISIN(ctx context.Context, id, isin string, confirmMismatch bool) (*ISINUpdateResult, error) {
	in, err := s.Store.GetInstrument(ctx, id)
	if err != nil {
		return nil, err
	}
	isin = strings.ToUpper(strings.TrimSpace(isin))
	check := s.checkISINForInstrument(ctx, in, isin)
	if !check.Valid {
		return nil, bad("%s", check.Error)
	}
	if in.Kind == "etf" && check.Found && !check.Match.Matched && !confirmMismatch {
		return nil, bad("%s Confirm the mismatch to use this ISIN anyway.", check.Message)
	}
	if err := s.Store.UpdateInstrumentISIN(ctx, id, isin); err != nil {
		return nil, err
	}
	in.ISIN = isin
	warnings := make([]string, 0)
	if in.Kind == "etf" {
		if check.Found {
			snapshot, err := s.ETF.Fetch(ctx, isin)
			if err != nil {
				warnings = append(warnings, fmt.Sprintf("justETF composition unavailable for %s (%s): %v", in.Symbol, isin, err))
			} else {
				snapshot.InstrumentID = in.ID
				if _, err := s.Store.SaveSnapshot(ctx, *snapshot); err != nil {
					warnings = append(warnings, fmt.Sprintf("Could not save ETF composition for %s: %v", in.Symbol, err))
				}
			}
		} else {
			warnings = append(warnings, fmt.Sprintf("ISIN saved, but justETF composition could not be loaded for %s (%s): %s", in.Symbol, isin, check.Error))
		}
	}
	fresh, err := s.Store.GetInstrument(ctx, id)
	if err != nil {
		return nil, err
	}
	return &ISINUpdateResult{Instrument: *fresh, Warnings: warnings, Check: check}, nil
}

// resolveETFISIN looks a fund up on justETF by ticker (then fund name when the
// ticker yields nothing) and accepts only a profile that matches the
// instrument's ticker/listing and name.
func (s *Service) resolveETFISIN(ctx context.Context, symbol, name string) (*etf.Profile, error) {
	queries := make([]string, 0, 2)
	if ticker := baseTicker(symbol); ticker != "" {
		queries = append(queries, ticker)
	} else if n := strings.TrimSpace(name); n != "" {
		queries = append(queries, n)
	}
	probe := &model.Instrument{Symbol: symbol, ProviderSymbol: symbol, Name: name}
	seen := map[string]bool{}
	var lastErr error
	for _, q := range queries {
		results, err := s.ETF.Search(ctx, q)
		if err != nil {
			lastErr = err
			continue
		}
		tried := 0
		for _, r := range results {
			isin := strings.ToUpper(strings.TrimSpace(r.ISIN))
			if !isValidISIN(isin) || seen[isin] {
				continue
			}
			seen[isin] = true
			profile, err := s.ETF.Profile(ctx, isin)
			if err != nil {
				continue
			}
			tried++
			if assessISINMatch(probe, profile).Matched {
				return profile, nil
			}
			if tried >= 4 {
				break
			}
		}
	}
	return nil, lastErr
}
