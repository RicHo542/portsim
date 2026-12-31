package composition

import (
	"html"
	"math"
	"strings"
)

const (
	AssetEquity      = "equity"
	AssetFixedIncome = "fixed_income"
	AssetCash        = "cash"
	AssetDerivative  = "derivative"
	AssetFund        = "fund"
	AssetRealEstate  = "real_estate"
	AssetCommodity   = "commodity"
	AssetOther       = "other"
	AssetUnknown     = "unknown"
)

// CleanText trims whitespace and collapses internal runs to single spaces. It
// also decodes HTML entities some issuer APIs leave in security names.
func CleanText(s string) string {
	s = html.UnescapeString(s)
	s = strings.TrimSpace(s)
	if s == "" {
		return ""
	}
	return strings.Join(strings.Fields(s), " ")
}

func isPlaceholder(s string) bool {
	switch strings.ToLower(strings.TrimSpace(s)) {
	case "", "-", "--", "n/a", "na", "none", "null":
		return true
	}
	return false
}

// CleanISIN returns an upper-case ISIN-shaped identifier or "".
func CleanISIN(raw string) string {
	s := strings.ToUpper(strings.TrimSpace(raw))
	if len(s) != 12 {
		return ""
	}
	for i, r := range s {
		if i < 2 {
			if r < 'A' || r > 'Z' {
				return ""
			}
			continue
		}
		if !(r >= 'A' && r <= 'Z') && !(r >= '0' && r <= '9') {
			return ""
		}
	}
	return s
}

var isoToCountry = map[string]string{
	"AE": "United Arab Emirates", "AR": "Argentina", "AT": "Austria", "AU": "Australia",
	"BE": "Belgium", "BG": "Bulgaria", "BH": "Bahrain", "BM": "Bermuda", "BR": "Brazil",
	"BS": "Bahamas", "CA": "Canada", "CH": "Switzerland", "CL": "Chile", "CN": "China",
	"CO": "Colombia", "CR": "Costa Rica", "CY": "Cyprus", "CZ": "Czech Republic",
	"DE": "Germany", "DK": "Denmark", "EE": "Estonia", "EG": "Egypt", "ES": "Spain",
	"FI": "Finland", "FR": "France", "GB": "United Kingdom", "GR": "Greece", "HK": "Hong Kong",
	"HR": "Croatia", "HU": "Hungary", "ID": "Indonesia", "IE": "Ireland", "IL": "Israel",
	"IN": "India", "IS": "Iceland", "IT": "Italy", "JO": "Jordan", "JP": "Japan",
	"KE": "Kenya", "KR": "South Korea", "KW": "Kuwait", "KY": "Cayman Islands",
	"KZ": "Kazakhstan", "LI": "Liechtenstein", "LK": "Sri Lanka", "LT": "Lithuania",
	"LU": "Luxembourg", "LV": "Latvia", "MA": "Morocco", "MC": "Monaco", "MT": "Malta",
	"MU": "Mauritius", "MX": "Mexico", "MY": "Malaysia", "NG": "Nigeria", "NL": "Netherlands",
	"NO": "Norway", "NZ": "New Zealand", "OM": "Oman", "PA": "Panama", "PE": "Peru",
	"PH": "Philippines", "PK": "Pakistan", "PL": "Poland", "PT": "Portugal", "PY": "Paraguay",
	"QA": "Qatar", "RO": "Romania", "RU": "Russia", "SA": "Saudi Arabia", "SE": "Sweden",
	"SG": "Singapore", "SI": "Slovenia", "SK": "Slovakia", "TH": "Thailand", "TN": "Tunisia",
	"TR": "Turkey", "TW": "Taiwan", "UA": "Ukraine", "US": "United States", "UY": "Uruguay",
	"VE": "Venezuela", "VN": "Vietnam", "ZA": "South Africa", "JE": "Jersey", "GG": "Guernsey",
	"IM": "Isle of Man", "PR": "Puerto Rico", "MO": "Macau", "KH": "Cambodia", "MM": "Myanmar",
	"BN": "Brunei", "LA": "Laos", "MN": "Mongolia", "BD": "Bangladesh", "FJ": "Fiji",
	"PG": "Papua New Guinea", "JM": "Jamaica", "TT": "Trinidad and Tobago", "BB": "Barbados",
	"GH": "Ghana", "EC": "Ecuador", "BO": "Bolivia", "SN": "Senegal", "CI": "Ivory Coast",
	"ZW": "Zimbabwe", "ZM": "Zambia", "TZ": "Tanzania", "UG": "Uganda", "ET": "Ethiopia",
	"GE": "Georgia", "AM": "Armenia", "AZ": "Azerbaijan", "UZ": "Uzbekistan", "RS": "Serbia",
	"BA": "Bosnia and Herzegovina", "ME": "Montenegro", "MK": "North Macedonia", "AL": "Albania",
}

var countryAliases = map[string]string{
	"united states of america":          "United States",
	"usa":                               "United States",
	"us":                                "United States",
	"u.s.":                              "United States",
	"uk":                                "United Kingdom",
	"great britain":                     "United Kingdom",
	"britain":                           "United Kingdom",
	"england":                           "United Kingdom",
	"korea":                             "South Korea",
	"korea, republic of":                "South Korea",
	"republic of korea":                 "South Korea",
	"korea (south)":                     "South Korea",
	"south korea":                       "South Korea",
	"taiwan, province of china":         "Taiwan",
	"taiwan (province of china)":        "Taiwan",
	"taiwan, china":                     "Taiwan",
	"hong kong sar":                     "Hong Kong",
	"hong kong, china":                  "Hong Kong",
	"china, people's republic of":       "China",
	"people's republic of china":        "China",
	"china (mainland)":                  "China",
	"russian federation":                "Russia",
	"czechia":                           "Czech Republic",
	"czech":                             "Czech Republic",
	"viet nam":                          "Vietnam",
	"turkiye":                           "Turkey",
	"türkiye":                           "Turkey",
	"uae":                               "United Arab Emirates",
	"united arab emirates (uae)":        "United Arab Emirates",
	"cayman islands":                    "Cayman Islands",
	"cayman is":                         "Cayman Islands",
	"bermuda":                           "Bermuda",
	"isle of man":                       "Isle of Man",
	"ivory coast":                       "Ivory Coast",
	"cote d'ivoire":                     "Ivory Coast",
	"côte d'ivoire":                     "Ivory Coast",
	"slovak republic":                   "Slovakia",
	"macedonia":                         "North Macedonia",
	"swaziland":                         "Eswatini",
	"congo, democratic republic of the": "DR Congo",
	"brasil":                            "Brazil",
	"mexico":                            "Mexico",
}

var nameToISO = func() map[string]string {
	m := make(map[string]string, len(isoToCountry)+len(countryAliases))
	for code, name := range isoToCountry {
		m[strings.ToLower(name)] = code
	}
	for alias, canonical := range countryAliases {
		for code, name := range isoToCountry {
			if name == canonical {
				m[alias] = code
				break
			}
		}
	}
	return m
}()

// NormalizeCountry turns ISO codes or country name variants into the display
// names used by the exposure views (the same labels justETF publishes).
func NormalizeCountry(raw string) string {
	s := strings.TrimSpace(raw)
	if isPlaceholder(s) {
		return ""
	}
	upper := strings.ToUpper(s)
	if name, ok := isoToCountry[upper]; ok {
		return name
	}
	key := strings.ToLower(strings.Join(strings.Fields(s), " "))
	if canonical, ok := countryAliases[key]; ok {
		return canonical
	}
	for _, name := range isoToCountry {
		if strings.EqualFold(name, s) {
			return name
		}
	}
	// Sometimes issuers append the region, e.g. "United States (US)".
	if i := strings.Index(key, " ("); i > 0 {
		base := strings.TrimSpace(key[:i])
		if canonical, ok := countryAliases[base]; ok {
			return canonical
		}
		if code, ok := nameToISO[base]; ok {
			return isoToCountry[code]
		}
	}
	return s
}

var sectorAliases = map[string]string{
	"technology":                  "Technology",
	"information technology":      "Technology",
	"tech":                        "Technology",
	"information tech":            "Technology",
	"finance":                     "Finance",
	"financials":                  "Finance",
	"financial":                   "Finance",
	"financial services":          "Finance",
	"banks":                       "Finance",
	"healthcare":                  "Healthcare",
	"health care":                 "Healthcare",
	"health":                      "Healthcare",
	"consumer non-cyclicals":      "Consumer Non-Cyclicals",
	"consumer staples":            "Consumer Non-Cyclicals",
	"consumer non-cyclical":       "Consumer Non-Cyclicals",
	"consumer defensive":          "Consumer Non-Cyclicals",
	"consumer cyclicals":          "Consumer Cyclicals",
	"consumer discretionary":      "Consumer Cyclicals",
	"consumer cyclical":           "Consumer Cyclicals",
	"consumer services":           "Consumer Cyclicals",
	"telecommunication":           "Telecommunication",
	"telecommunications":          "Telecommunication",
	"telecom":                     "Telecommunication",
	"communication services":      "Telecommunication",
	"communications":              "Telecommunication",
	"energy":                      "Energy",
	"oil & gas":                   "Energy",
	"oil and gas":                 "Energy",
	"oil, gas & consumable fuels": "Energy",
	"industrials":                 "Industrials",
	"industrial":                  "Industrials",
	"non-energy materials":        "Non-Energy Materials",
	"materials":                   "Non-Energy Materials",
	"basic materials":             "Non-Energy Materials",
	"utilities":                   "Utilities",
	"utility":                     "Utilities",
	"real estate":                 "Real Estate",
	"sovereign":                   "Sovereign",
	"government":                  "Sovereign",
	"government bonds":            "Sovereign",
	"business services":           "Business Services",
}

// NormalizeSector maps GICS/ICB sector names onto the labels the exposure
// views and existing justETF snapshots use. Unknown labels are kept verbatim.
func NormalizeSector(raw string) string {
	s := CleanText(raw)
	if isPlaceholder(s) {
		return ""
	}
	if canonical, ok := sectorAliases[strings.ToLower(s)]; ok {
		return canonical
	}
	return s
}

// NormalizeAssetClass maps issuer-specific asset class labels to a small
// vocabulary. An empty label becomes AssetUnknown (still included in
// look-through) rather than being silently dropped.
func NormalizeAssetClass(raw string) string {
	s := strings.ToLower(CleanText(raw))
	if s == "" {
		return AssetUnknown
	}
	switch {
	case s == "equity" || s == "equities" || s == "stock" || s == "stocks":
		return AssetEquity
	case strings.HasPrefix(s, "eq.stock") || (strings.HasPrefix(s, "eq.") && !strings.HasPrefix(s, "eq.reit") && !strings.HasPrefix(s, "eq.etf")):
		return AssetEquity
	case strings.HasPrefix(s, "eq.reit"):
		return AssetRealEstate
	case strings.HasPrefix(s, "eq.etf") || strings.HasPrefix(s, "fund") || strings.HasPrefix(s, "mutual fund") || s == "etf":
		return AssetFund
	case s == "fixed income" || s == "fixed_income" || s == "bond" || s == "bonds" || strings.HasPrefix(s, "fi."):
		return AssetFixedIncome
	case s == "cash" || s == "currency" || s == "money market" || s == "cash collateral and margins" ||
		s == "fx" || strings.HasPrefix(s, "mm.") || strings.HasPrefix(s, "ct.") || strings.HasPrefix(s, "crny") ||
		strings.HasPrefix(s, "currency."):
		return AssetCash
	case s == "futures" || s == "future" || s == "swaps" || s == "swap" || s == "forwards" || s == "forward" ||
		s == "option" || s == "options" || s == "derivative" || s == "warrant" || strings.HasPrefix(s, "de."):
		return AssetDerivative
	case s == "real estate":
		return AssetRealEstate
	case s == "commodity" || s == "commodities" || s == "etc" || s == "etp":
		return AssetCommodity
	case s == "other" || s == "not classified" || s == "unclassified":
		return AssetOther
	default:
		return AssetOther
	}
}

// IsExcludedFromLookThrough reports whether a holding should be left out of
// country/sector/company aggregation (cash and derivatives are not exposure).
func IsExcludedFromLookThrough(assetClass string) bool {
	return assetClass == AssetCash || assetClass == AssetDerivative
}

// NormalizeCurrency upper-cases a currency code, returning "" for placeholders.
func NormalizeCurrency(raw string) string {
	s := strings.ToUpper(CleanText(raw))
	if isPlaceholder(s) || len(s) != 3 {
		return ""
	}
	for _, r := range s {
		if r < 'A' || r > 'Z' {
			return ""
		}
	}
	return s
}

func clamp01(v float64) float64 {
	if math.IsNaN(v) || v < 0 {
		return 0
	}
	if v > 1 {
		return 1
	}
	return v
}
