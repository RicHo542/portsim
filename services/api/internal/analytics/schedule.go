package analytics

import "time"

const DateLayout = "2006-01-02"

func ParseDate(s string) (time.Time, error) {
	return time.Parse(DateLayout, s)
}

func FormatDate(t time.Time) string { return t.UTC().Format(DateLayout) }

func scheduleInterval(schedule string) int {
	switch schedule {
	case "monthly":
		return 1
	case "quarterly":
		return 3
	case "semiannual":
		return 6
	case "annual":
		return 12
	default:
		return 3
	}
}

func isReviewMonth(month time.Month, interval int) bool {
	return int(month)%interval == 0
}

// ReviewDates returns period-end review dates in [from, to] for the schedule.
func ReviewDates(schedule string, from, to time.Time) []string {
	from = time.Date(from.Year(), from.Month(), from.Day(), 0, 0, 0, 0, time.UTC)
	to = time.Date(to.Year(), to.Month(), to.Day(), 0, 0, 0, 0, time.UTC)
	if to.Before(from) {
		return nil
	}
	interval := scheduleInterval(schedule)
	out := make([]string, 0)
	cursor := time.Date(from.Year(), from.Month(), 1, 0, 0, 0, 0, time.UTC)
	for !cursor.After(to) {
		end := time.Date(cursor.Year(), cursor.Month()+1, 0, 0, 0, 0, 0, time.UTC)
		if !end.Before(from) && !end.After(to) && isReviewMonth(cursor.Month(), interval) {
			out = append(out, FormatDate(end))
		}
		cursor = cursor.AddDate(0, 1, 0)
	}
	return out
}

// NextReviewDate returns the first scheduled review date strictly after the given date.
func NextReviewDate(schedule string, after time.Time) string {
	interval := scheduleInterval(schedule)
	cursor := time.Date(after.Year(), after.Month(), 1, 0, 0, 0, 0, time.UTC)
	for i := 0; i < 24; i++ {
		end := time.Date(cursor.Year(), cursor.Month()+1, 0, 0, 0, 0, 0, time.UTC)
		if isReviewMonth(cursor.Month(), interval) && end.After(after) {
			return FormatDate(end)
		}
		cursor = cursor.AddDate(0, 1, 0)
	}
	return ""
}

// LatestReviewDate returns the most recent scheduled review date on or before the date.
func LatestReviewDate(schedule string, on time.Time) string {
	interval := scheduleInterval(schedule)
	cursor := time.Date(on.Year(), on.Month(), 1, 0, 0, 0, 0, time.UTC)
	for i := 0; i < 24; i++ {
		end := time.Date(cursor.Year(), cursor.Month()+1, 0, 0, 0, 0, 0, time.UTC)
		if isReviewMonth(cursor.Month(), interval) && !end.After(on) {
			return FormatDate(end)
		}
		cursor = cursor.AddDate(0, -1, 0)
	}
	return ""
}
