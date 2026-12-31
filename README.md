# Portsim

**Portsim is a local-first ETF and stock portfolio lab.** Build weighted model portfolios, study how they would have behaved historically, project them toward a savings target, look through to the companies and countries you actually own, and define a rebalancing policy that tells you what to trade and when a review would have triggered.

It is built with **Bun + Hono + React/MUI + ECharts** on the web side, and **Go + PostgreSQL** on the backend. Market history and FX come from Yahoo Finance; ETF composition comes from public justETF profiles with a CSV import fallback.

> Educational analysis only — historical returns and forward projections are not investment advice.

---

## Quick start (Docker Compose)

Requirements: **Docker Desktop** (macOS/Windows) or Docker Engine with the Compose plugin (Linux). Nothing else needs to be installed — Go, Bun and Postgres all run inside containers.

### Double-click launchers (recommended)

1. Install [Docker Desktop](https://www.docker.com/products/docker-desktop/) and open it once so the engine is running.
2. Download this repository and unpack it (or `git clone` it).
3. Start Portsim from the `scripts/` folder:
   - **macOS:** double-click **`scripts/start-mac.command`**. If macOS warns about an unidentified developer on a browser-downloaded copy, right-click it → **Open** once.
   - **Windows:** double-click **`scripts/start-windows.bat`**.
   - **Linux:** run **`./scripts/start-linux.sh`** from the repo root (or `bash scripts/start-linux.sh`).

The launcher starts Docker Desktop automatically on macOS/Windows if needed, waits for Docker, and checks for local `portsim-api` and `portsim-web` images:

- **images missing** → builds them and starts the stack (`docker compose up -d --build`);
- **images present** → starts the existing images without rebuilding (`docker compose up -d`).

It then waits for the app, opens `http://localhost:3000` in the browser, and prints a short status. After the first start you can simply run the same launcher again.

To force a rebuild after pulling new code, run `./scripts/start-mac.command --rebuild` (macOS), `scripts\start-windows.bat --rebuild` (Windows), or `./scripts/start-linux.sh --rebuild` (Linux), or run `docker compose up -d --build` directly.

### Manual start / useful commands

```bash
docker compose up -d --build   # build if needed and start in the background
docker compose ps              # container health
docker compose logs -f         # follow logs
docker compose down            # stop containers (data volume is kept)
make smoke                     # browser smoke test against the running stack (needs local Chrome)
```

On a **fresh database**, the API seeds a demo universe from live providers before it begins serving: four UCITS ETFs (EUNL.DE, VWCE.DE, IS3N.DE, EXSA.DE), SAP.DE and AAPL, daily history up to 20 years, FX pairs for EUR/USD/GBP/CHF, justETF composition snapshots, and three example portfolios (Global Core 80/20, World plus Europe, Tech Tilt). This normally takes 10–30 seconds; the web container starts once the API health check passes. If the providers are unreachable, the API still starts; you can add instruments from the **Data** page once connectivity returns.

Defaults: web `http://localhost:3000`, API `http://localhost:8080`, Postgres `localhost:55432` (user/password/db all `portsim`). Override host ports or credentials by copying `.env.example` to `.env`.

### Data persistence

Postgres data lives in the named Docker volume `portsim_pgdata`. It survives restarts, stopping containers with `docker compose down`, and rebuilding/replacing images. It is only deleted by explicitly removing the volume — `docker compose down -v` / `make reset-data`, deleting volumes manually, or resetting/uninstalling Docker Desktop with its data.

To start over with a fresh seed:

```bash
make reset-data         # deletes the Docker Postgres volume — all saved portfolios are lost
docker compose up -d --build
```

---

## What you can do

| Area                             | What is implemented                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Portfolios list**              | Search by name, tag, ticker or holding; sort by favourites/recent/name/starting value; filter favourites only. Cards show tags, favourite star, starting capital, target, asset-mix chips (Equities/Cash) and top holdings. Edit tags and toggle favourites directly; the list preserves your data while search/sort is client-side.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| **Overview / portfolio builder** | The first portfolio tab is the creation/editing workspace: an always-expanded **Portfolio builder** card (no collapse) for ETFs, stocks and cash, with a **Total** footer row showing the allocation value and percentage. A **Weights / Amounts** toggle lets you enter either percentages or the actual invested value per holding: amounts derive the shares automatically, and their total becomes the portfolio starting capital when saved. Four live donut charts inside the builder (Regions, Countries, Sectors, Top companies) show coverage centres, legends and cash/unclassified slices, with a **Hide unclassified** switch to view the classified mix without the unclassified slice. Charts recompute (debounced) from draft weights as holdings are added, removed or reweighted. Information and warning messages sit at the bottom of the builder. Unsaved changes are protected when leaving the page or switching tabs.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| **Performance**                  | Its own portfolio tab. Interactive ECharts growth chart starting from the portfolio's initial capital (1Y/3Y/5Y/10Y/Max/custom), buy-and-hold or periodically rebalanced modes, calendar-year returns, drawdown, CAGR, average calendar-year return, annualised volatility, max drawdown, best/worst year, and metric info tooltips. A visible **Common timeframe used** note shows the exact shared dates and years covered by every metric and chart; it highlights when the selected range had to be limited to the holdings' shared history.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| **Portfolio settings**           | A **Portfolio settings** button in the portfolio header is available on every tab. It edits portfolio name, base currency, initial capital, monthly contribution, target amount, target duration, growth lookback and **history window** (common across holdings or per-holding) in one place. New portfolios default to a **10-year common window**; existing saved portfolios keep their previous settings until changed. Initial capital drives the Performance chart, Savings target projection and Rebalance trade sizing; the other values drive the savings projection.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| **Savings target**               | Its own portfolio tab. The **Range of outcomes** bootstrap is always shown as the primary view (there is no show/hide toggle): chance to reach target, median outcome, 10th–90th range, percentile fan chart, ending-value histogram, a visible note naming the common timeframe sampled, and an info icon that opens a modal explaining the method with the current run's parameters. When the deterministic projection uses a common window, an equivalent note inside the single-rate section shows its applied common timeframe. A **Single-rate projection** accordion follows: deterministic projection from one weighted-average CAGR per holding, with info tooltips for projected value, surplus/shortfall, required monthly contribution, required annual return, projected-vs-target chart, per-holding assumptions, applied window dates and editable manual overrides. It starts collapsed while the simulation is available, opens automatically when the simulation is unavailable or fails, and also opens automatically when history needs attention (with the actual common span and quick actions for a shorter lookback, longest common window, per-holding history or a manual override). Growth assumptions rows link to the **Holdings** tab. A **What-if playground** provides unsaved contribution/horizon sliders with compact icon controls to revert the sliders to saved values or save those two values into Portfolio settings. Insufficient history is flagged, never silently extrapolated. |
| **Exposure**                     | Look-through region, country, sector and company exposure for direct stocks plus ETFs. Coverage badges explain classified vs unclassified weight; company exposure uses ETF top holdings. An **Exposure map** card is the primary chart view, offering treemaps per dimension and a **Target vs current** grouped bar view driven by the saved rebalancing targets. Detailed regions, countries, sectors, companies, guardrails and fund composition sources live in collapsible accordion rows (one open at a time, with comfortable expanded padding); the old region pie chart has been removed. Multiple ETFs and direct holdings contributing to the same company are aggregated.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| **Rebalancing**                  | Target allocation (including target-only instruments) entered either as **weights or amounts**; amounts are converted into target shares of their total, prefilled from the portfolio value used in the check. Review schedule, absolute or relative drift bands, minimum trade size, cost estimate, exposure guardrails. Current check produces a cash-balanced buy/sell preview with approximate shares and next review date. Historical simulation shows when scheduled reviews would have breached the bands, pre-trade drift, trades, turnover and estimated costs, plus a **drift-over-time chart with orange markers for each rebalance point** (and the absolute band line). Guardrails are checked for both the target mix and the saved current mix.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| **Holdings**                     | Its own portfolio tab with a collapsible **Holdings & history** section per position (one open at a time, deep-linkable with `?holding=<instrumentId>`). Collapsed rows summarise available history, full-history CAGR with max drawdown, applied projection CAGR/source and applied window; expanding shows the full **Position overview** with growth chart, yearly returns and monthly return distribution. The Growth assumptions table on Savings target links straight to the matching holding.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| **Compare**                      | Two to four saved portfolios on the same start capital, common time window and currency. Overlay growth chart, side-by-side metrics with **best/weakest shading**, optional baseline selection with per-cell deltas, optional savings-projection comparison (projected value, growth, required monthly/annual return, target status and each portfolio's applied history window; defaulting to **Max available** common history so shorter-history portfolios still project, with lookback and history-window selectors), and top look-through exposures per portfolio. When a selected lookback is too long for a portfolio, the comparison explains the actual common span and offers quick actions to use the longest common window or per-holding history instead of extrapolating. **What-if copies** let you edit holdings and weights from a saved base portfolio and compare the temporary variant alongside the originals without saving or overwriting it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| **Instrument search**            | The portfolio picker searches by ticker, ETF name or 12-character ISIN (local catalogue first, then Yahoo Finance). ISIN queries are also resolved through justETF, which returns fund exchange listings; selecting one carries its ISIN so fund composition loads automatically. Filter chips narrow results to All / ETFs / Stocks / Local, and Yahoo ETF results without an ISIN expose an optional ISIN field so composition loads reliably on add.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| **Data**                         | Add instruments from Yahoo Finance by ticker or ISIN; refresh one or all instruments (including automatic justETF ISIN resolution for ETFs missing one); inspect price-range/FX/composition freshness with explicit **ISIN missing / composition not loaded / loaded** status; edit an instrument's ISIN per row with automatic validation and a justETF fund match check (name/ticker/listing similarity, with explicit confirmation for mismatches); delete unused instruments with a confirmation dialog (removes stored price history and ETF composition snapshots; instruments held by a portfolio or listed in a rebalance target are protected until removed there); import ETF composition from CSV; see data warnings. justETF snapshots are fetched server-side and cached with as-of dates.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| **No auth**                      | Deliberately absent. Bind this to localhost or a trusted machine only. Do not expose it to the public internet without adding authentication.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |

The initial planning document lives in [`initial_plan.md`](./initial_plan.md).

---

## How the numbers work

All weights are stored as decimal fractions (`0.64` = 64%) and rendered as percentages. Every analysis converts values into the portfolio base currency using daily FX.

### Historical performance

- Uses daily **adjusted closes** (total return where the provider supplies a reliable adjusted series) and FX, converted to the base currency.
- Portfolios use dates where all current holdings have usable price and FX data. This common window avoids look-ahead bias from holding an asset before it existed and keeps the current-weight backtest coherent; Performance shows the exact common timeframe used and highlights when the selected range had to be limited to it. If a selected timeframe starts before common history, the window is clamped with a visible note and warning.
- **Buy & hold** buys units at the start and lets weights drift. **Periodically rebalanced** resets to saved weights at each review period (calendar period ends, executed on the next common trading day).
- `CAGR = (V_end / V_start)^(1/T) − 1`, with `T` in actual days / 365.25.
- Volatility is daily return standard deviation × √252. Max drawdown is the largest peak-to-trough decline. Calendar-year returns use each year's last available value (the first/last partial year is labelled in the UI).

### Projection

- New portfolios default to a **10-year trailing lookback** and a **common history window**; 3Y, 5Y, 10Y and Max stay selectable, and existing portfolios keep their saved lookback and per-holding mode until changed.
- **Common window:** every holding that needs a historical CAGR uses the same start and end dates — dates on which all of them have a usable adjusted close and FX conversion. If the selected lookback is longer than the common history, the projection is refused rather than silently shortened. The Savings target tab and the Compare page show the actual common span and buttons to use a shorter lookback, the longest common window (the Compare default), per-holding history or a manual override. A holding with a valid manual override no longer constrains the common window.
- **Per-holding window:** each holding uses its own available history inside the selected lookback. A holding with less history than requested is flagged and the projection is invalid until the user shortens the lookback or enters a manual override (there is a 0.09-year tolerance for calendar rounding).
- Each historical holding gets `g_i = (P_end / P_start)^(1/T) − 1` in base currency, using the applied window dates and `T` in actual days / 365.25. Cash has 0% unless manually overridden.
- The portfolio growth assumption is `g_p = Σ w_i × g_i` — deliberately different from historical portfolio CAGR because it weights each asset's own historical CAGR at current weights. It is a deterministic assumption, not a forecast.
- Monthly rate `r_m = (1 + g_p)^(1/12) − 1`; end-of-month contributions; `FV = P0(1+r_m)^n + C((1+r_m)^n − 1)/r_m` (`P0 + Cn` when `r_m = 0`).
- Required monthly contribution solves for `C`; required annual return is solved numerically (bisection). Projection is nominal, before taxes and before fees not already embedded in historical prices.
- Each assumption includes the window actually used (`windowStart`, `windowEnd`, `windowYears`), available history, source and warnings; overrides are stored on the portfolio.

### Position overview and Holdings tab

- The **Holdings** portfolio tab lists one collapsible accordion per position. Collapsed rows show available history, full-history CAGR and max drawdown, applied projection CAGR/source and the applied window. Expanding a row loads the full Position overview; one row is open at a time, and the open holding is reflected in the URL (`?holding=<instrumentId>`).
- The **Growth assumptions** table on Savings target no longer expands inline; its history icon links directly to `/portfolios/:id/holdings?holding=<instrumentId>` so the matching row opens there.
- The overview request carries the saved lookback, window mode and growth overrides, and runs the same projection engine first so the applied CAGR, source and window match the projection assumptions.
- The overview always uses the holding's full available daily history in base currency: growth of 10,000 chart, full-history CAGR, maximum drawdown, observation count and the applied lookback window highlighted on the chart.
- **Yearly statistics:** calendar-year returns bar chart plus average year, best/worst year and positive-year count. The first and last partial calendar years cover only the available history.
- **Monthly statistics:** a bar-chart distribution of all monthly total returns (negative bins red, positive bins green, dynamic 8–18 equal-width bins), plus average month, best and worst month, share of positive months, annualised volatility from month-end returns (`std × √12`) and the number of monthly returns.
- Cash is shown as a 0% local-return position with an explanation instead of charts. A manual override reports the manual CAGR and no historical window; an insufficient-history holding still shows its full-history statistics and why no projection window was applied.

### Range of outcomes (historical bootstrap)

- With a valid deterministic projection, the Savings target tab runs a **joint historical block bootstrap** over the same horizon, always using a common window for the selected lookback. Manual CAGR overrides and cash-only plans do not affect the simulation inputs; overrides apply only to the deterministic line.
- Monthly total return per holding is `(adjusted close_month × FX_month) / (adjusted close_prev × FX_prev) − 1` using month-end values in the portfolio base currency; cash returns 0% in base currency. Only months where every holding has a return inside the window are used.
- Each of the **5,000 seeded paths** starts with initial capital allocated to saved weights. For each simulated month, one historical row is drawn and every holding receives its own return from that same row, preserving co-movement. Contributions are then added in proportion to saved weights, and every 12th month the portfolio is rebalanced to saved weights.
- Sampling draws consecutive **12-month blocks** with replacement from the common monthly history. With 12–23 available monthly returns it falls back to drawing individual months; with fewer than 12, or when common history is too short for the lookback, the section explains why the simulation is unavailable while the deterministic projection still works.
- The seed depends only on the history setup (holdings, window, block length), not on capital, contribution, horizon or target, so what-if slider changes reuse the same sampled return sequences.
- Outputs: monthly 10th/25th/50th/75th/90th percentile paths (fan chart), a 40-bin histogram of ending values, median outcome, 10th–90th percentile range and **chance to reach target** (share of ending values at or above the target). Volatility drag can put the median below the smooth deterministic line; the UI labels the range as based on past volatility, not a forecast.
- The info icon beside **Historical bootstrap** opens a modal that explains the four steps (joint monthly history table, random alternative histories/blocks, plan rules for contributions and annual rebalancing, percentile and target-probability summaries), lists the current run's paths, horizon, sampled window, sampling block and target chance, and states the assumptions and limitations.
- The deterministic **Single-rate projection** (cards, chart, Growth assumptions and overrides) is kept as a collapsible reference and fallback. The bootstrap range is always shown on the Savings target tab (it explains when history is insufficient); the deterministic section auto-opens when the bootstrap is unavailable or fails, or when the deterministic projection itself is invalid, and auto-collapses again when the bootstrap is available and the user has not manually toggled it. Manual CAGR overrides and cash-only fallbacks remain deterministic-only.

### Look-through exposure

- A direct stock contributes its portfolio weight to its company, country, region and sector.
- An ETF contributes `ETF weight × snapshot weight` for countries, sectors and top holdings. Country rows are mapped to regions. Residual buckets such as `Other` are treated as unclassified, not as real exposures.
- Coverage is classified weight divided by **invested weight**; unclassified remainder is shown as a fraction of the total portfolio. Company rows are keyed by a normalised company name (legal suffixes stripped), which merges direct holdings with the same company inside ETFs.
- Snapshots always carry source and as-of date. A missing snapshot makes that ETF unclassified for look-through; composition is not invented.

### Rebalancing

- **Drift:** `d_i = w_i − t_i` in percentage points. A review breaches if `|d_i| > band` (absolute points) or `|d_i|/t_i > band` (relative to target). A positive holding with a 0% target is always a breach.
- **Trade preview:** `Δ_i = t_i × V − v_i`; buys and sells net to zero. Share counts are approximate (fractional units). Trades below minimum size are flagged as leaving residual drift.
- **When:** next/last scheduled review date are shown for the current check. The historical simulation starts from saved weights, checks band breaches only on scheduled calendar period ends, and rebalances fully when triggered. It does not forecast future breaches and does not include contributions.
- **Guardrails:** limits on region/country/sector/company exposure are evaluated against the target mix and the current saved mix. With incomplete look-through coverage a limit can be `ok`, `violation`, or `unverified` (the unclassified portion could change the answer). A constraint optimiser that picks ETF weights is intentionally not included.

### Comparison

Portfolios are evaluated over a common date range and in one comparison currency. Each portfolio's series is recalculated on the overlapping window so short histories cannot give one portfolio an unfair longer period.

---

## Architecture

```
Browser — React 19 + MUI 7 + ECharts + TanStack Query
        │  same-origin /api/*  (client bundled with Bun, no Vite)
        ▼
Hono 5 on Bun — static assets, /api proxy, request boundary for future auth
        │  internal HTTP
        ▼
Go 1.25 API — modular monolith: instruments, portfolios, analytics, ingestion
        ├── PostgreSQL 17 (instruments, bars, FX, ETF snapshots, portfolios, policies)
        ├── Yahoo Finance adapter (search, daily chart, stock profile, FX)
        ├── justETF adapter (public ETF profile HTML → composition snapshot)
        └── CSV composition importer
```

- **Web** (`apps/web`): React + TypeScript + MUI 7 + Emotion, Apache ECharts 6 via a small ResizeObserver wrapper, TanStack Query 5, React Router 7. Bun's bundler builds hashed assets; no Vite or Node build toolchain. Hono serves the built SPA, handles SPA fallback, proxies `/api/*` and caches immutable assets. The desktop side navigation is a fixed compact icon rail (64px) with tooltips for each destination; it is intentionally not collapsible. Mobile keeps the full overlay drawer.
- **API** (`services/api`): Go 1.25, chi router, pgx/v5. Embedded SQL migrations run at startup. Ingestion runs synchronously in-process during add/refresh (no external job queue); failures become warnings or HTTP errors. Dedicated `cmd/api` and `cmd/seed` binaries.
- **Database**: Postgres 17. Tables: `instruments`, `price_bars`, `fx_rates`, `etf_snapshots`, `etf_holdings`, `etf_exposure_values`, `portfolios`, `portfolio_holdings`, `rebalance_policies`, `rebalance_targets`, `exposure_constraints`.
- **Contract**: [`api/openapi.yaml`](./api/openapi.yaml) documents every route and core schema. The TypeScript client (`apps/web/client/src/api.ts`) is hand-written to that contract; generation was not wired into the build.

### Repository layout

```
.
├── apps/web/
│   ├── client/src/            # React app: pages, reusable components, feature folders (pages/compare, pages/exposure, pages/rebalance, pages/portfolios, pages/data, pages/dashboard), theme, API client, tests
│   ├── server/index.ts        # Hono server + API proxy
│   ├── scripts/smoke.ts       # Playwright-core browser smoke test (system Chrome)
│   ├── build.ts               # Bun bundler script (watch mode supported)
│   ├── Dockerfile
│   └── package.json / bun.lock
├── services/api/
│   ├── cmd/api/               # API server entrypoint
│   ├── cmd/seed/              # Explicit demo seeding command
│   ├── internal/analytics/    # Performance, projection, exposure, rebalancing + tests
│   ├── internal/etf/          # justETF parser + fixture test
│   ├── internal/market/       # Yahoo Finance adapter
│   ├── internal/service/      # Orchestration and validation, split into portfolio, projection, rebalance, compare, composition, instruments and seed files
│   ├── internal/store/        # pgx data access by domain (portfolios, policies, market data, snapshots) + embedded migrations
│   ├── internal/httpapi/      # Router/helpers plus domain handler files (instruments, portfolios, rebalance/compare)
│   └── Dockerfile
├── api/openapi.yaml
├── compose.yaml
├── scripts/
│   ├── start-mac.command      # macOS double-click launcher
│   ├── start-windows.bat      # Windows double-click launcher
│   ├── start-linux.sh         # Linux launcher
│   └── dev.sh                 # Native dev runner (DB in Docker, API/web local)
├── Makefile
├── initial_plan.md
└── idea.md
```

---

## Local development without Docker for API/web

Requirements: Go 1.25+, Bun 1.3+, Docker (only for Postgres), optionally Chrome for the smoke test.

```bash
make install            # go mod download + bun install
make dev                # starts db container, builds/runs Go API, Bun builds + Hono server
```

`make dev` checks that ports 3000/8080 are free first, so stop the Compose web/API containers (`make docker-down`) before using it. It runs the API on `:8080`, rebuilds the client on source changes, and serves Hono on `:3000`. The first native start also seeds demo data into an empty database.

Prefer separate terminals? Run these three in order:

```bash
make db-up
make api                # terminal 1 — Go API with go run
make web-dev            # terminal 2 — Bun --hot Hono server (run `make web-build` once before)
```

Or use `make seed` to populate an empty DB without starting the API.

### Environment variables

| Variable                                        | Default                                                              | Used by                                     |
| ----------------------------------------------- | -------------------------------------------------------------------- | ------------------------------------------- |
| `DATABASE_URL`                                  | `postgres://portsim:portsim@localhost:55432/portsim?sslmode=disable` | native API and seed                         |
| `PORT`                                          | `8080` (API) / `3000` (web)                                          | API / Hono (Compose wires these internally) |
| `API_URL`                                       | `http://localhost:8080`                                              | Hono proxy target                           |
| `SEED_DEMO`                                     | `true`                                                               | API: seed on empty database                 |
| `LOG_LEVEL`                                     | `info`                                                               | API (`debug` for request logs)              |
| `WEB_PORT`, `API_PORT`, `DB_PORT`, `POSTGRES_*` | see `.env.example`                                                   | Compose host ports / credentials            |
| `CHROME_PATH`                                   | auto-detected                                                        | `make smoke`                                |

---

## Makefile commands

```text
make install       Install Go modules and Bun packages
make docker-up     Build and start Postgres + API + web (primary path)
make docker-down   Stop/remove containers (keeps the data volume)
make docker-logs   Follow logs
make docker-ps     Container health
make psql          Open psql in the Postgres container
make reset-data    Delete the data volume (DESTRUCTIVE)
make dev           Native API + Hono, Postgres in Docker
make dev-stop      Stop what make dev started (native processes + Postgres)
make db-up         Start only Postgres
make api           Run the Go API natively
make seed          Seed demo data into an empty DB
make web           Build client + serve Hono (production mode)
make web-dev       Hono with Bun --hot (pair with make api)
make web-build     Bundle the client with Bun
make test          Go tests + Bun tests
make typecheck     TypeScript type check
make build         Compile Go binaries + bundle web client
make smoke         Browser smoke test (needs running stack + Chrome)
make fmt           gofmt Go sources
make tidy          go mod tidy + bun install
make clean         Remove dist/bin/.tmp artifacts
```

`make smoke` drives a real browser through the full journey — create a portfolio (new defaults: 10-year common window), add SAP.DE and EUNL.DE from the picker (the second by ISIN), set weights and save the allocation, verify the four live donut charts inside the **Portfolio builder**, open the **Performance** tab, change initial capital/contribution/target/horizon in **Portfolio settings** and confirm the Performance chart and **Savings target** tab pick them up, verify the bootstrap is shown first (deterministic collapsed), open the bootstrap explanation modal, expand the single-rate projection, override SAP's growth assumption and save it, follow the history link to SAP.DE's Position overview in the **Holdings** tab (growth, yearly and monthly distribution charts), inspect exposure, verify default rebalance targets follow the new holdings, change targets, save the policy, verify buy/sell preview and simulation, compare against saved samples, inspect data, then delete the test portfolio. It cleans up after itself even on failure and saves a screenshot to `/tmp/portsim_e2e_failure.png`.

Additional browser checks covered the bootstrap auto-open/auto-collapse behaviour, invalid common history, manual override making the deterministic projection valid while the simulation stays unavailable, the monthly return histogram, Holdings accordions switching one at a time with the previous overview unmounted, the cash explanation, settings **History window** control, what-if slider recalculation with the same paths, the short common-history quick actions and the 5-year common projection/simulation. Amount-mode checks covered the always-expanded builder, prefilled invested values and derived shares, saving amounts as weights with the total overwriting starting capital, invalid-amount validation and Revert, rebalancer target amounts normalised to saved policy weights, and switching back to weights.

---

## Testing and quality

- `make test` runs Go unit tests and Bun tests (formatting, draft validation/normalisation, amount parsing, prefilling and derived-weight helpers).
- Go tests cover schedule generation, buy-and-hold vs rebalanced performance, FX conversion, cash-only series, projection formulas (required contribution/return, short-history refusal, manual override), common vs per-holding window policy (short common history, max common window, overrides removed from common-window requirements), holding overview yearly/monthly stats, drawdown and monthly-return histogram (bin count, contiguity, count totals), seeded joint bootstrap simulation (5,000 default paths, constant-return determinism, single-month fallback, insufficient history, joint row preservation, annual rebalancing effect, histogram totals, target probability), look-through exposure/overlap/coverage and guardrail statuses, trade preview math, minimum trade flags, and rebalancing simulation. The justETF parser is tested against saved real profile pages for the four seeded ETFs plus synthetic validation-rejection cases, search-page config/result tests, and an opt-in live compatibility test (`make test-live`); service tests cover ISIN check-digit validation and fund match heuristics (ticker/listing collision protection).
- `make typecheck` passes with strict TypeScript.
- The browser smoke test exercises the full UI against the running stack; it completed without console or page errors during verification.
- API edge cases verified: validation errors (weight sums, CSV weight range), revision conflicts (409), live Yahoo add/search, CSV import, stale ID cleanup and the new overview/simulation endpoints against live stored history.

---

## Data source notes and limitations

- **Yahoo Finance** endpoints used here are public but unofficial: search, daily chart with adjusted closes, `quoteSummary` asset profile (stock country/sector with cookie/crumb), and FX pairs. Rate limits, symbol mapping, adjusted-close conventions or endpoint availability can change. All calls go through `internal/market`; failures never overwrite the last good data. Latest quotes are only stored as part of daily history; the app does not stream live prices. A commercial data adapter can replace Yahoo without touching analytics.
- **justETF** public profile pages are parsed server-side for top 10 holdings, countries and sectors, with the reference date from the page, and their exchange-listing table resolves ISIN searches to tradeable symbols. The ETF screener search is also used to resolve a ticker or fund name to an ISIN when an ETF is added or refreshed without one, and per-row ISIN edits are validated against the justETF profile and compared with the stored ticker/listings and fund name. US-domiciled funds (e.g. QQQM) are not covered by justETF. There is no official API contract; pages can change. The UI always shows coverage (top holdings are partial for company exposure) and as-of date. Use **Data → Import ETF composition** with a CSV if you need fuller or offline composition. Before a snapshot is stored it is validated (reference date present and plausible, every table row parsed, country/sector weights totaling ~100%, consistent holdings coverage); a failed fetch or validation keeps the previous snapshot and the warning names its as-of date. The parser is covered by saved real-page fixtures, with an opt-in live drift check via `make test-live`.
- **FX** pairs are fetched via Yahoo for all four supported currencies when a currency is first seen. If a pair cannot be loaded, analyses using that currency show an actionable error rather than guessing.
- **No live trading, taxes, transaction settlement, or actual broker quantities.** Portfolios are weighted models with notional capital and fractional units in simulation.
- **No authentication.** The Compose stack publishes ports on all interfaces by default; use it on a trusted/local machine only or change port bindings to `127.0.0.1` in `compose.yaml` before exposing the host.
- **Seed data** comes from live providers; the exact holdings and prices reflect whatever was current when the volume was first seeded. Restarting with an existing volume does not re-seed.
- **Inspection caveat:** public justETF pages aggregate smaller countries/sectors into “Other”; those buckets are intentionally unclassified in Portsim.
