# Repository Guidelines

## Project Structure & Module Organization

Backend code lives in `backend/app/`: `agent/` coordinates capabilities, `api/` exposes FastAPI routes, `services/` contains domain logic, `workers/` runs ingestion, and `db/` owns persistence. Revisions are in `backend/migrations/`, scripts in `backend/scripts/`, and tests in `backend/tests/{unit,integration}/`. The Next.js UI is under `frontend/src/`, with routes in `app/`, shared UI in `components/`, and API helpers in `lib/`. Docs are in `docs/` (index: `docs/README.md`): the spec and ADRs in `docs/design/`, the agent contract in `docs/protocol/`, other teams' infrastructure guides in `docs/infra/`; `docker-compose.yml` orchestrates deployment.

## Build, Test, and Development Commands

- `docker compose up -d --build`: build and start the complete local stack.
- `cd backend && uv sync`: install Python 3.12 dependencies from `uv.lock`.
- `uv run pytest`: run fast unit tests (integration tests are excluded by default).
- `uv run pytest -m "integration or not integration"`: run all tests with PostgreSQL and Redis available.
- `uv run ruff check .`: lint and validate Python imports.
- `cd frontend && npm ci && npm run dev`: install locked dependencies and start the UI on port 3000.
- `npm run lint && npm run typecheck && npm run build`: reproduce frontend CI checks.
- `npm run gen:api`: regenerate `src/lib/api-types.ts` from a backend running on port 8008.

## Coding Style & Naming Conventions

Use four spaces in Python, type hints for public interfaces, and Ruff's 120-character limit. Name Python functions `snake_case`, classes `PascalCase`, and constants `UPPER_SNAKE_CASE`. TypeScript uses two spaces, `PascalCase` components, `camelCase` functions, and the `@/` import alias. Keep server data loading inside Suspense boundaries and follow `frontend/AGENTS.md`.

## Testing Guidelines

Pytest supports async tests. Name files `test_*.py`, keep isolated logic in `tests/unit/`, and mark service-backed cases with `@pytest.mark.integration`. Add regression tests with behavioral changes. No coverage threshold is enforced; CI requires unit and integration suites to pass.

## Commit & Pull Request Guidelines

History uses Conventional Commit-style subjects such as `feat: phase 4 - fault injection...`; use an imperative `type: summary` format (`feat`, `fix`, `test`, `docs`, or `chore`). Keep commits focused. Pull requests should explain the user-visible change, list validation commands, link relevant issues/spec sections, and include screenshots for UI changes. Ensure backend lint/tests and frontend lint/typecheck/build pass before review.

## Security & Configuration

Copy `.env.example` to `.env`; never commit credentials. Change the default `ADMIN_PASSWORD` outside local development, and treat `GEMINI_API_KEY` and `LOCAL_SHARED_SECRET` as secrets. Preserve the documented non-LLM fallbacks when adding AI features.
