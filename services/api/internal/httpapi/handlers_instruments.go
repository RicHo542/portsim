package httpapi

import (
	"github.com/go-chi/chi/v5"
	"net/http"
	"portsim/api/internal/service"
	"strings"
)

// ---------- Instruments & data ----------

func (s *Server) listInstruments(w http.ResponseWriter, r *http.Request) {
	includeCash := r.URL.Query().Get("includeCash") == "true"
	items, err := s.svc.Store.ListInstruments(r.Context(), r.URL.Query().Get("query"), includeCash)
	if err != nil {
		s.fail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"items": items})
}

func (s *Server) searchInstruments(w http.ResponseWriter, r *http.Request) {
	items, warnings, err := s.svc.Search(r.Context(), r.URL.Query().Get("q"))
	if err != nil {
		s.fail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"items": items, "warnings": warnings})
}

func (s *Server) addInstrument(w http.ResponseWriter, r *http.Request) {
	var req service.AddInstrumentRequest
	if err := decodeJSON(r, &req, 64<<10); err != nil {
		writeError(w, http.StatusBadRequest, "bad_request", err.Error())
		return
	}
	in, warnings, err := s.svc.AddInstrument(r.Context(), req)
	if err != nil {
		s.fail(w, r, err)
		return
	}
	writeJSON(w, http.StatusCreated, map[string]any{"instrument": in, "warnings": warnings})
}

func (s *Server) deleteInstrument(w http.ResponseWriter, r *http.Request) {
	if err := s.svc.DeleteInstrument(r.Context(), chi.URLParam(r, "id")); err != nil {
		s.fail(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (s *Server) checkInstrumentISIN(w http.ResponseWriter, r *http.Request) {
	var req struct {
		ISIN string `json:"isin"`
	}
	if err := decodeJSON(r, &req, 4<<10); err != nil {
		writeError(w, http.StatusBadRequest, "bad_request", err.Error())
		return
	}
	res, err := s.svc.CheckInstrumentISIN(r.Context(), chi.URLParam(r, "id"), req.ISIN)
	if err != nil {
		s.fail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, res)
}

func (s *Server) setInstrumentISIN(w http.ResponseWriter, r *http.Request) {
	var req struct {
		ISIN            string `json:"isin"`
		ConfirmMismatch bool   `json:"confirmMismatch"`
	}
	if err := decodeJSON(r, &req, 4<<10); err != nil {
		writeError(w, http.StatusBadRequest, "bad_request", err.Error())
		return
	}
	res, err := s.svc.UpdateInstrumentISIN(r.Context(), chi.URLParam(r, "id"), req.ISIN, req.ConfirmMismatch)
	if err != nil {
		s.fail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, res)
}

func (s *Server) refreshInstrument(w http.ResponseWriter, r *http.Request) {
	warnings, err := s.svc.RefreshInstrument(r.Context(), chi.URLParam(r, "id"))
	if err != nil {
		s.fail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"warnings": warnings})
}

func (s *Server) dataStatus(w http.ResponseWriter, r *http.Request) {
	resp, err := s.svc.DataStatus(r.Context())
	if err != nil {
		s.fail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, resp)
}

func (s *Server) refreshAll(w http.ResponseWriter, r *http.Request) {
	warnings, err := s.svc.RefreshAll(r.Context())
	if err != nil {
		s.fail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"warnings": warnings})
}

func (s *Server) importComposition(w http.ResponseWriter, r *http.Request) {
	var req struct {
		InstrumentID string `json:"instrumentId"`
		AsOfDate     string `json:"asOfDate"`
		CSV          string `json:"csv"`
	}
	if err := decodeJSON(r, &req, 2<<20); err != nil {
		writeError(w, http.StatusBadRequest, "bad_request", err.Error())
		return
	}
	if strings.TrimSpace(req.InstrumentID) == "" || strings.TrimSpace(req.CSV) == "" {
		writeError(w, http.StatusBadRequest, "validation_error", "instrumentId and csv are required")
		return
	}
	snap, err := s.svc.ImportCompositionCSV(r.Context(), req.InstrumentID, req.AsOfDate, req.CSV)
	if err != nil {
		s.fail(w, r, err)
		return
	}
	writeJSON(w, http.StatusCreated, map[string]any{"snapshot": snap})
}
