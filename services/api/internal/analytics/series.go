package analytics

import (
	"sort"
	"strings"
	"time"

	"portsim/api/internal/model"
)

// AssetSeries bundles an instrument with its current weight, full daily bar history
// and daily FX series expressing units of the analysis base currency per 1 unit of
// the instrument's local currency. FX may be nil when local and base currencies match.
type AssetSeries struct {
	Instrument model.Instrument
	Weight     float64
	Bars       []model.Bar
	FX         []model.FXRate
}

type fxSeries struct {
	dates []string
	rates []float64
	cash  bool
}

func newFXSeries(rates []model.FXRate, isCash bool) fxSeries {
	f := fxSeries{dates: make([]string, 0, len(rates)), rates: make([]float64, 0, len(rates)), cash: isCash}
	for _, r := range rates {
		f.dates = append(f.dates, r.Date)
		f.rates = append(f.rates, r.Rate)
	}
	return f
}

// rateOn returns the latest rate on or before date. Cash (same-currency) is constant 1.
func (f fxSeries) rateOn(date string) (float64, bool) {
	if f.cash {
		return 1, true
	}
	if len(f.dates) == 0 {
		return 0, false
	}
	idx := sort.Search(len(f.dates), func(i int) bool { return f.dates[i] > date }) - 1
	if idx < 0 {
		return 0, false
	}
	return f.rates[idx], true
}

type assetView struct {
	AssetSeries
	prices map[string]float64
	isCash bool
	fx     fxSeries
}

func newAssetView(a AssetSeries, baseCurrency string) *assetView {
	v := &assetView{AssetSeries: a, prices: make(map[string]float64, len(a.Bars))}
	v.isCash = a.Instrument.Kind == "cash"
	for _, b := range a.Bars {
		p := b.AdjClose
		if p <= 0 {
			p = b.Close
		}
		if p > 0 {
			v.prices[b.Date] = p
		}
	}
	sameCurrency := strings.EqualFold(a.Instrument.Currency, baseCurrency)
	v.fx = newFXSeries(a.FX, sameCurrency)
	return v
}

// localPrice returns the total-return price in the local currency.
func (v *assetView) localPrice(date string) (float64, bool) {
	if v.isCash {
		return 1, true
	}
	p, ok := v.prices[date]
	return p, ok
}

func (v *assetView) basePrice(date string) (float64, bool) {
	price, ok := v.localPrice(date)
	if !ok {
		return 0, false
	}
	rate, ok := v.fx.rateOn(date)
	if !ok || rate <= 0 {
		return 0, false
	}
	return price * rate, true
}

// commonDates returns dates present in every non-cash asset and for which every
// asset has an FX conversion, restricted to [from, to] when non-empty.
func commonDates(views []*assetView, from, to string) []string {
	var primary *assetView
	for _, v := range views {
		if v.isCash || v.Weight <= 0 {
			continue
		}
		if primary == nil || len(v.Bars) < len(primary.Bars) {
			primary = v
		}
	}
	if primary == nil {
		// Cash-only portfolio: build a month-end series covering up to ten years,
		// capped at today so the chart has a meaningful range without pretending
		// there are market prices.
		now := time.Now().UTC()
		start := from
		end := to
		if start == "" {
			start = FormatDate(now.AddDate(-10, 0, 0))
		}
		if end == "" {
			end = FormatDate(now)
		}
		st, err1 := ParseDate(start)
		et, err2 := ParseDate(end)
		if err1 != nil || err2 != nil {
			return nil
		}
		out := make([]string, 0)
		cursor := time.Date(st.Year(), st.Month(), 1, 0, 0, 0, 0, time.UTC)
		for !cursor.After(et) && len(out) < 600 {
			endOfMonth := time.Date(cursor.Year(), cursor.Month()+1, 0, 0, 0, 0, 0, time.UTC)
			d := endOfMonth
			if d.After(et) {
				d = et
			}
			if !d.Before(st) {
				ds := FormatDate(d)
				if len(out) == 0 || out[len(out)-1] != ds {
					out = append(out, ds)
				}
			}
			cursor = cursor.AddDate(0, 1, 0)
		}
		if len(out) == 0 {
			out = append(out, FormatDate(et))
		}
		return out
	}

	dates := make([]string, 0, len(primary.Bars))
	for _, b := range primary.Bars {
		dates = append(dates, b.Date)
	}
	sort.Strings(dates)
	out := make([]string, 0, len(dates))
	for _, d := range dates {
		if from != "" && d < from {
			continue
		}
		if to != "" && d > to {
			continue
		}
		ok := true
		for _, v := range views {
			if v.Weight <= 0 {
				continue
			}
			if _, has := v.basePrice(d); !has {
				ok = false
				break
			}
		}
		if ok {
			out = append(out, d)
		}
	}
	return out
}
