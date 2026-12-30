package httpapi

import (
	"github.com/go-chi/chi/v5"
	"net/http"
	"portsim/api/internal/model"
	"portsim/api/internal/service"
	"strconv"
)

// ---------- Portfolios ----------

func (s *Server) listPortfolios(w http.ResponseWriter, r *http.Request) {
	items, err := s.svc.ListPortfolios(r.Context())
	if err != nil {
		s.fail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"items": items})
}

func (s *Server) createPortfolio(w http.ResponseWriter, r *http.Request) {
	var in service.PortfolioInput
	if err := decodeJSON(r, &in, 256<<10); err != nil {
		writeError(w, http.StatusBadRequest, "bad_request", err.Error())
		return
	}
	p, err := s.svc.CreatePortfolio(r.Context(), in)
	if err != nil {
		s.fail(w, r, err)
		return
	}
	writeJSON(w, http.StatusCreated, p)
}

func (s *Server) getPortfolio(w http.ResponseWriter, r *http.Request) {
	p, err := s.svc.GetPortfolio(r.Context(), chi.URLParam(r, "id"))
	if err != nil {
		s.fail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, p)
}

func (s *Server) updatePortfolio(w http.ResponseWriter, r *http.Request) {
	var in service.PortfolioInput
	if err := decodeJSON(r, &in, 256<<10); err != nil {
		writeError(w, http.StatusBadRequest, "bad_request", err.Error())
		return
	}
	p, err := s.svc.UpdatePortfolio(r.Context(), chi.URLParam(r, "id"), in)
	if err != nil {
		s.fail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, p)
}

func (s *Server) deletePortfolio(w http.ResponseWriter, r *http.Request) {
	if err := s.svc.DeletePortfolio(r.Context(), chi.URLParam(r, "id")); err != nil {
		s.fail(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (s *Server) updatePortfolioMeta(w http.ResponseWriter, r *http.Request) {
	var in service.PortfolioMetaInput
	if err := decodeJSON(r, &in, 32<<10); err != nil {
		writeError(w, http.StatusBadRequest, "bad_request", err.Error())
		return
	}
	p, err := s.svc.UpdatePortfolioMeta(r.Context(), chi.URLParam(r, "id"), in)
	if err != nil {
		s.fail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, p)
}

func (s *Server) duplicatePortfolio(w http.ResponseWriter, r *http.Request) {
	p, err := s.svc.DuplicatePortfolio(r.Context(), chi.URLParam(r, "id"))
	if err != nil {
		s.fail(w, r, err)
		return
	}
	writeJSON(w, http.StatusCreated, p)
}

func (s *Server) performance(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	req := service.PerformanceRequest{
		Range: q.Get("range"), From: q.Get("from"), To: q.Get("to"), Mode: q.Get("mode"), Schedule: q.Get("schedule"),
	}
	if v, err := strconv.ParseFloat(q.Get("initialCapital"), 64); err == nil {
		req.InitialCapital = v
	}
	resp, err := s.svc.Performance(r.Context(), chi.URLParam(r, "id"), req)
	if err != nil {
		s.fail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, resp)
}

func (s *Server) exposure(w http.ResponseWriter, r *http.Request) {
	resp, err := s.svc.Exposure(r.Context(), chi.URLParam(r, "id"))
	if err != nil {
		s.fail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, resp)
}

func (s *Server) exposureComparison(w http.ResponseWriter, r *http.Request) {
	resp, err := s.svc.ExposureComparison(r.Context(), chi.URLParam(r, "id"))
	if err != nil {
		s.fail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, resp)
}

func (s *Server) exposurePreview(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Holdings []model.HoldingWeight `json:"holdings"`
	}
	if err := decodeJSON(r, &req, 128<<10); err != nil {
		writeError(w, http.StatusBadRequest, "bad_request", err.Error())
		return
	}
	resp, err := s.svc.ExposurePreview(r.Context(), req.Holdings)
	if err != nil {
		s.fail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, resp)
}

func (s *Server) projection(w http.ResponseWriter, r *http.Request) {
	var req service.ProjectionRequest
	if r.ContentLength != 0 {
		if err := decodeJSON(r, &req, 64<<10); err != nil {
			writeError(w, http.StatusBadRequest, "bad_request", err.Error())
			return
		}
	}
	resp, err := s.svc.Projection(r.Context(), chi.URLParam(r, "id"), req)
	if err != nil {
		s.fail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, resp)
}

func (s *Server) projectionSimulation(w http.ResponseWriter, r *http.Request) {
	var req service.OutcomeSimulationRequest
	if r.ContentLength != 0 {
		if err := decodeJSON(r, &req, 64<<10); err != nil {
			writeError(w, http.StatusBadRequest, "bad_request", err.Error())
			return
		}
	}
	resp, err := s.svc.ProjectionSimulation(r.Context(), chi.URLParam(r, "id"), req)
	if err != nil {
		s.fail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, resp)
}

func (s *Server) holdingOverview(w http.ResponseWriter, r *http.Request) {
	var req service.HoldingOverviewRequest
	if r.ContentLength != 0 {
		if err := decodeJSON(r, &req, 64<<10); err != nil {
			writeError(w, http.StatusBadRequest, "bad_request", err.Error())
			return
		}
	}
	resp, err := s.svc.HoldingOverview(r.Context(), chi.URLParam(r, "id"), chi.URLParam(r, "instrumentId"), req)
	if err != nil {
		s.fail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, resp)
}
