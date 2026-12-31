package service

import (
	"testing"

	"portsim/api/internal/model"
)

func TestShouldKeepExistingSnapshot(t *testing.T) {
	cases := []struct {
		name     string
		existing *model.ETFSnapshot
		incoming *model.ETFSnapshot
		want     bool
	}{
		{name: "older incoming is ignored", existing: &model.ETFSnapshot{AsOfDate: "2026-12-01"}, incoming: &model.ETFSnapshot{AsOfDate: "2026-11-30"}, want: true},
		{name: "same date replaces", existing: &model.ETFSnapshot{AsOfDate: "2026-12-01"}, incoming: &model.ETFSnapshot{AsOfDate: "2026-12-01"}, want: false},
		{name: "newer date replaces", existing: &model.ETFSnapshot{AsOfDate: "2026-12-01"}, incoming: &model.ETFSnapshot{AsOfDate: "2026-12-02"}, want: false},
		{name: "no existing snapshot", existing: nil, incoming: &model.ETFSnapshot{AsOfDate: "2026-12-02"}, want: false},
		{name: "missing existing date", existing: &model.ETFSnapshot{}, incoming: &model.ETFSnapshot{AsOfDate: "2026-12-02"}, want: false},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if got := shouldKeepExistingSnapshot(tc.existing, tc.incoming); got != tc.want {
				t.Fatalf("shouldKeepExistingSnapshot() = %v, want %v", got, tc.want)
			}
		})
	}
}
