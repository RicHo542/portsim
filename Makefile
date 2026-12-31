SHELL := /bin/bash
.DEFAULT_GOAL := help

COMPOSE ?= docker compose
API_PORT ?= 8080
WEB_PORT ?= 3000
DB_PORT ?= 55432
POSTGRES_USER ?= portsim
POSTGRES_PASSWORD ?= portsim
POSTGRES_DB ?= portsim
DATABASE_URL ?= postgres://$(POSTGRES_USER):$(POSTGRES_PASSWORD)@localhost:$(DB_PORT)/$(POSTGRES_DB)?sslmode=disable
CHROME_PATH ?=

.PHONY: help install db-up docker-up docker-down docker-logs docker-ps psql reset-data \
	api web web-build web-dev dev dev-stop seed test test-go test-web test-live refresh-justetf-fixtures typecheck build fmt tidy clean smoke

help:
	@echo "Portsim — common commands"
	@echo ""
	@echo "  make install       Install Go modules and Bun packages"
	@echo "  make docker-up     Build and start Postgres + API + web (Docker Compose)  [primary]"
	@echo "  make docker-down   Stop and remove the Compose containers (data volume kept)"
	@echo "  make docker-logs   Follow logs from all Compose services"
	@echo "  make docker-ps     Show container status and health"
	@echo "  make psql          Open psql in the Postgres container"
	@echo "  make reset-data    Stop containers and DELETE the Postgres/portfolio volume"
	@echo ""
	@echo "  make dev           Run API + Hono/web natively, Postgres in Compose (needs Bun + Go)"
	@echo "  make dev-stop      Stop what 'make dev' started (native processes + Postgres container)"
	@echo "  make db-up         Start only the Postgres container"
	@echo "  make api           Run the Go API natively against the Compose Postgres"
	@echo "  make seed          Backfill the demo universe into an empty database"
	@echo "  make web           Build the client and serve it with Hono (production mode)"
	@echo "  make web-dev       Serve Hono with Bun hot reload (use two terminals with make api)"
	@echo "  make web-build     Bundle the browser client with Bun (no Vite)"
	@echo ""
	@echo "  make test          Run Go tests and Bun tests"
	@echo "  make test-live     Hit live justETF profiles to detect page drift (needs network)"
	@echo "  make refresh-justetf-fixtures  Re-download saved justETF parser fixtures (review before committing)"
	@echo "  make typecheck     TypeScript type check for the web app"
	@echo "  make build         Compile Go binaries and bundle the web client"
	@echo "  make smoke         Browser smoke test — needs a running stack + Chrome (CHROME_PATH optional)"
	@echo "  make fmt           Format Go sources"
	@echo "  make tidy          go mod tidy + bun install"
	@echo "  make clean         Remove local build artifacts (keeps node_modules and Docker data)"
	@echo ""
	@echo "  Overrides: API_PORT=$(API_PORT) WEB_PORT=$(WEB_PORT) DB_PORT=$(DB_PORT) DATABASE_URL=..."
	@echo "  First Compose start seeds live demo data from Yahoo Finance and justETF (~10–30 s)."

install:
	cd services/api && go mod download
	cd apps/web && bun install

db-up:
	$(COMPOSE) up -d db

docker-up:
	$(COMPOSE) up -d --build
	@echo "Portsim is starting at http://localhost:$(WEB_PORT) — run 'make docker-ps' to check readiness."

docker-down:
	$(COMPOSE) down

docker-logs:
	$(COMPOSE) logs -f --tail=120

docker-ps:
	$(COMPOSE) ps

psql:
	$(COMPOSE) exec db sh -c 'psql -U "$$POSTGRES_USER" -d "$$POSTGRES_DB"'

reset-data:
	@echo "This deletes the Postgres volume and all saved portfolios. Continuing in 3 seconds…"
	@sleep 3
	$(COMPOSE) down -v

api:
	cd services/api && DATABASE_URL='$(DATABASE_URL)' PORT='$(API_PORT)' go run ./cmd/api

seed:
	cd services/api && DATABASE_URL='$(DATABASE_URL)' go run ./cmd/seed

web-build:
	cd apps/web && bun run build

web: web-build
	cd apps/web && API_URL='http://localhost:$(API_PORT)' PORT='$(WEB_PORT)' bun server/index.ts

web-dev: web-build
	cd apps/web && API_URL='http://localhost:$(API_PORT)' PORT='$(WEB_PORT)' bun run dev

dev:
	API_PORT='$(API_PORT)' WEB_PORT='$(WEB_PORT)' DB_PORT='$(DB_PORT)' DATABASE_URL='$(DATABASE_URL)' ./scripts/dev.sh

dev-stop:
	./scripts/stop-dev.sh

test: test-go test-web

test-go:
	cd services/api && go test ./...

test-web:
	cd apps/web && bun test

test-live:
	cd services/api && JUSTETF_LIVE=1 go test ./internal/etf -run TestJustETFCompat -v
	cd services/api && COMPOSITION_LIVE=1 go test ./internal/composition/stack -run TestLiveStack -v

refresh-justetf-fixtures:
	./scripts/refresh-justetf-fixtures.sh

typecheck:
	cd apps/web && bun run typecheck

build:
	cd services/api && mkdir -p bin && go build -trimpath -o bin/portsim-api ./cmd/api && go build -trimpath -o bin/portsim-seed ./cmd/seed
	cd apps/web && bun run build

smoke:
	cd apps/web && BASE_URL='http://localhost:$(WEB_PORT)' CHROME_PATH='$(CHROME_PATH)' bun run scripts/smoke.ts

fmt:
	cd services/api && gofmt -w cmd internal

tidy:
	cd services/api && go mod tidy
	cd apps/web && bun install

clean:
	rm -rf apps/web/dist services/api/bin .tmp
