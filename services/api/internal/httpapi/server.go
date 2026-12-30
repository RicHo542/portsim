package httpapi

import (
	"encoding/json"
	"errors"
	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
	"io"
	"log/slog"
	"net/http"
	"portsim/api/internal/service"
	"portsim/api/internal/store"
)

type Server struct {
	svc *service.Service
}

func New(svc *service.Service) http.Handler {
	s := &Server{svc: svc}
	r := chi.NewRouter()
	r.Use(middleware.RequestID)
	r.Use(middleware.Recoverer)
	r.Use(s.accessLog)

	r.Get("/health", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
	})

	r.Route("/api", func(r chi.Router) {
		r.Get("/instruments", s.listInstruments)
		r.Get("/instruments/search", s.searchInstruments)
		r.Post("/instruments", s.addInstrument)
		r.Delete("/instruments/{id}", s.deleteInstrument)
		r.Post("/instruments/{id}/isin/check", s.checkInstrumentISIN)
		r.Put("/instruments/{id}/isin", s.setInstrumentISIN)
		r.Post("/instruments/{id}/refresh", s.refreshInstrument)

		r.Get("/portfolios", s.listPortfolios)
		r.Post("/portfolios", s.createPortfolio)
		r.Get("/portfolios/{id}", s.getPortfolio)
		r.Put("/portfolios/{id}", s.updatePortfolio)
		r.Delete("/portfolios/{id}", s.deletePortfolio)
		r.Patch("/portfolios/{id}/meta", s.updatePortfolioMeta)
		r.Post("/portfolios/{id}/duplicate", s.duplicatePortfolio)
		r.Get("/portfolios/{id}/performance", s.performance)
		r.Get("/portfolios/{id}/exposure", s.exposure)
		r.Get("/portfolios/{id}/exposure/comparison", s.exposureComparison)
		r.Post("/exposure/preview", s.exposurePreview)
		r.Post("/portfolios/{id}/projection", s.projection)
		r.Post("/portfolios/{id}/projection/simulation", s.projectionSimulation)
		r.Post("/portfolios/{id}/holdings/{instrumentId}/overview", s.holdingOverview)
		r.Get("/portfolios/{id}/rebalance-policy", s.getPolicy)
		r.Put("/portfolios/{id}/rebalance-policy", s.savePolicy)
		r.Get("/portfolios/{id}/rebalance/check", s.rebalanceCheck)
		r.Post("/portfolios/{id}/rebalance/simulate", s.simulateRebalance)

		r.Post("/comparisons", s.compare)

		r.Get("/data/status", s.dataStatus)
		r.Post("/data/refresh", s.refreshAll)
		r.Post("/data/imports/etf-composition", s.importComposition)
	})

	r.NotFound(func(w http.ResponseWriter, r *http.Request) {
		writeError(w, http.StatusNotFound, "not_found", "route not found")
	})
	r.MethodNotAllowed(func(w http.ResponseWriter, r *http.Request) {
		writeError(w, http.StatusMethodNotAllowed, "method_not_allowed", "method not allowed")
	})
	return r
}

func (s *Server) accessLog(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		next.ServeHTTP(w, r)
		if s.svc.Logger != nil {
			s.svc.Logger.Debug("http request", "method", r.Method, "path", r.URL.Path)
		}
	})
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	if v == nil {
		return
	}
	if err := json.NewEncoder(w).Encode(v); err != nil {
		slog.Error("write response", "error", err)
	}
}

func writeError(w http.ResponseWriter, status int, code, message string) {
	writeJSON(w, status, map[string]any{"error": map[string]string{"code": code, "message": message}})
}

func decodeJSON(r *http.Request, dst any, maxBytes int64) error {
	if maxBytes <= 0 {
		maxBytes = 1 << 20
	}
	body, err := io.ReadAll(io.LimitReader(r.Body, maxBytes+1))
	if err != nil {
		return errors.New("could not read request body")
	}
	if len(body) == 0 {
		return errors.New("request body is empty")
	}
	if int64(len(body)) > maxBytes {
		return errors.New("request body is too large")
	}
	if err := json.Unmarshal(body, dst); err != nil {
		return errors.New("invalid JSON request body")
	}
	return nil
}

func (s *Server) fail(w http.ResponseWriter, r *http.Request, err error) {
	var ve *service.ValidationError
	var ce *service.ConflictError
	switch {
	case errors.As(err, &ve):
		writeError(w, http.StatusBadRequest, "validation_error", ve.Message)
	case errors.As(err, &ce):
		writeError(w, http.StatusConflict, "conflict", ce.Message)
	case errors.Is(err, store.ErrNotFound):
		writeError(w, http.StatusNotFound, "not_found", "resource not found")
	case errors.Is(err, store.ErrConflict):
		writeError(w, http.StatusConflict, "conflict", "This portfolio was changed elsewhere. Reload it and try again.")
	default:
		s.svc.Logger.Error("request failed", "method", r.Method, "path", r.URL.Path, "error", err)
		writeError(w, http.StatusInternalServerError, "internal_error", "Something went wrong while processing the request.")
	}
}
