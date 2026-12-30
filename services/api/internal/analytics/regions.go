package analytics

import (
	"regexp"
	"strings"
)

var countryRegions = map[string]string{}

func init() {
	groups := map[string][]string{
		"North America": {"United States", "Canada", "Mexico", "Bermuda", "Cayman Islands", "Panama"},
		"Europe": {"United Kingdom", "Germany", "France", "Switzerland", "Netherlands", "Sweden", "Denmark",
			"Spain", "Italy", "Ireland", "Finland", "Norway", "Belgium", "Austria", "Portugal", "Poland",
			"Luxembourg", "Czech Republic", "Hungary", "Greece", "Romania", "Iceland", "Jersey", "Guernsey",
			"Isle of Man", "Russia", "Turkey"},
		"Asia Pacific": {"Japan", "Australia", "New Zealand", "Hong Kong", "Singapore", "South Korea", "Korea",
			"Taiwan", "China", "India", "Indonesia", "Thailand", "Malaysia", "Philippines", "Vietnam", "Pakistan",
			"Sri Lanka"},
		"Latin America": {"Brazil", "Chile", "Colombia", "Peru", "Argentina"},
		"Middle East & Africa": {"Israel", "South Africa", "United Arab Emirates", "Saudi Arabia", "Qatar", "Kuwait",
			"Egypt", "Nigeria", "Kenya", "Bahrain", "Jordan", "Oman"},
	}
	for region, countries := range groups {
		for _, c := range countries {
			countryRegions[strings.ToLower(strings.TrimSpace(c))] = region
		}
	}
}

// RegionForCountry maps a country label to a broad geographic region.
func RegionForCountry(country string) string {
	if r, ok := countryRegions[strings.ToLower(strings.TrimSpace(country))]; ok {
		return r
	}
	return "Other"
}

var companyPunctRe = regexp.MustCompile(`[^a-z0-9 ]+`)

var companyStopWords = map[string]struct{}{
	"inc": {}, "incorporated": {}, "corp": {}, "corporation": {}, "plc": {}, "ltd": {}, "limited": {},
	"co": {}, "company": {}, "sa": {}, "se": {}, "ag": {}, "nv": {}, "n": {}, "v": {}, "bv": {}, "b": {},
	"holdings": {}, "holding": {}, "group": {}, "the": {}, "llc": {}, "lp": {}, "class": {}, "a": {}, "c": {},
	"ordinary": {}, "shares": {}, "spons": {}, "adr": {}, "adrs": {},
}

// CompanyKey produces a stable, human-name based key so companies held directly and
// through different ETFs aggregate together despite legal-suffix variations.
func CompanyKey(name string) string {
	lower := strings.ToLower(strings.TrimSpace(name))
	lower = strings.ReplaceAll(lower, "&", " and ")
	lower = companyPunctRe.ReplaceAllString(lower, " ")
	words := strings.Fields(lower)
	kept := make([]string, 0, len(words))
	for _, w := range words {
		if _, stop := companyStopWords[w]; stop {
			continue
		}
		kept = append(kept, w)
	}
	if len(kept) == 0 {
		return strings.Join(words, " ")
	}
	return strings.Join(kept, " ")
}

func isResidualLabel(label string) bool {
	switch strings.ToLower(strings.TrimSpace(label)) {
	case "", "other", "others", "unknown", "unclassified", "not classified", "n/a", "none":
		return true
	}
	return false
}
