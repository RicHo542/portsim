package httpapi

import (
	"github.com/go-chi/chi/v5"
	"net/http"
	"portsim/api/internal/model"
	"portsim/api/internal/service"
	"strconv"
)

// ---------- Rebalancing ----------

func (s *Server) getPolicy(w http.ResponseWriter, r *http.Request) {
	policy, err := s.svc.GetPolicy(r.Context(), chi.URLParam(r, "id"))
	if err != nil {
		s.fail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, policy)
}

func (s *Server) savePolicy(w http.ResponseWriter, r *http.Request) {
	var in model.RebalancePolicy
	if err := decodeJSON(r, &in, 256<<10); err != nil {
		writeError(w, http.StatusBadRequest, "bad_request", err.Error())
		return
	}
	policy, err := s.svc.SavePolicy(r.Context(), chi.URLParam(r, "id"), in)
	if err != nil {
		s.fail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, policy)
}

func (s *Server) rebalanceCheck(w http.ResponseWriter, r *http.Request) {
	var value float64
	if v, err := strconv.ParseFloat(r.URL.Query().Get("value"), 64); err == nil {
		value = v
	}
	resp, err := s.svc.RebalanceCheck(r.Context(), chi.URLParam(r, "id"), value)
	if err != nil {
		s.fail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, resp)
}

func (s *Server) simulateRebalance(w http.ResponseWriter, r *http.Request) {
	var req service.SimulationRequest
	if r.ContentLength != 0 {
		if err := decodeJSON(r, &req, 64<<10); err != nil {
			writeError(w, http.StatusBadRequest, "bad_request", err.Error())
			return
		}
	}
	resp, err := s.svc.SimulateRebalance(r.Context(), chi.URLParam(r, "id"), req)
	if err != nil {
		s.fail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, resp)
}

func (s *Server) compare(w http.ResponseWriter, r *http.Request) {
	var req service.CompareRequest
	if err := decodeJSON(r, &req, 128<<10); err != nil {
		writeError(w, http.StatusBadRequest, "bad_request", err.Error())
		return
	}
	resp, err := s.svc.Compare(r.Context(), req)
	if err != nil {
		s.fail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, resp)
}
