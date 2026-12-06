# CLAUDE.md

@AGENTS.md

## What this is

News Agent (`team_10_news`) for the MI4304 multi-agent course: crawls Vietnamese news, serves `news_search`,
`news_summary`, `sentiment`, `trending_topics` to other teams' agents over `POST /messages`, and answers `/ask`
questions by calling other agents in parallel. Spec: `docs/design/spec.md`. Contract with other teams:
`docs/protocol/contract.md`. Infrastructure teams' guides: `docs/infra/`.

## Rules

- Commits: English, Conventional Commits (`feat:`, `fix:`, `docs:`, `chore:`), and **no `Co-Authored-By` or other AI
  attribution lines**. Commit or push only when asked.
- Language: `README.md`, `AGENTS.md`, `CLAUDE.md` and code comments in English. Spec, contract, ADRs and the dashboard
  UI in Vietnamese.
- Never commit `.env`, Gemini keys, Registry Join Tokens or credentials.
- Crawling stays polite: honest User-Agent, robots.txt, per-host rate limit (`services/politeness.py`). Never spoof a
  browser User-Agent.
- Everything must keep working without `GEMINI_API_KEY`: every LLM call has a non-LLM fallback, and results say which
  was used (`generated_by`, `method`, `mode_used`, `planned_by`).
- When a change alters the wire format, error codes, retry rules or capability schemas, update
  `docs/protocol/contract.md` in the same commit.

## Architecture in one breath

- Ports and adapters: `app/ports.py` defines Registry, Broker, Identity, Tracer. `adapters/local/` implements them
  for standalone runs; `factory.py` picks local or remote from `*_MODE` and wraps them with fault switches.
  Remote adapters exist for Teams 1–3 (`adapters/remote/`), not yet for Team 4. The real Broker is asynchronous and
  pull-based: `agent/inbox.py` pulls our mailbox, runs requests through the handler (`sender_verified=True`, the
  broker checks `from`) and hands replies to the waiting `PullBroker.send` through Redis. The Registry adapter only
  discovers; Team 1's Companion does the heartbeats. Contract §8.2 lists how envelope fields travel over the broker.
- Inbound: `agent/handler.py`: auth, principal must equal `from`, dedup by `message_id` (Redis), dispatch with
  timeout, message log, trace. Order matters.
- Outbound: `agent/client.py`: discovery (Redis cache, then Registry, then `agent_cache` table), retry keeping the
  same `message_id`, fan-out, failover. `agent/coordinator.py` runs plan steps in parallel and learns into
  `services/memory.py` (versions, TTL, conflict groups).
- Pipeline: scheduler, crawler, processor over Redis Streams (`workers/streams.py`, consumer groups, XAUTOCLAIM, DLQ);
  the enricher uses the `articles` table as its queue (`enriched_at IS NULL`, `FOR UPDATE SKIP LOCKED`).
- Migrations are raw SQL in Alembic, split per statement (asyncpg cannot run several in one call).

## Checking your work

- `cd backend && uv run ruff check . && uv run pytest -m "integration or not integration"`; integration tests need
  `docker compose up -d postgres redis`, otherwise they are skipped, not failed.
- With the full stack and mock agents up: `uv run python -m scripts.demo` runs the 7 acceptance scenarios
  (spec §12) and must end with 0 failed checks. It resets every fault it switches on.
- Frontend: `cd frontend && npm run lint && npm run typecheck && npm run build`. After changing backend response
  models, run `npm run gen:api` against a running backend and commit `src/lib/api-types.ts`.

## Gotchas

- Next.js 16 with Cache Components: data components call `connection()` and sit inside `<Suspense>`; `params` and
  `searchParams` are Promises. Read `frontend/AGENTS.md` and the bundled Next docs before frontend work.
- On Windows, send Vietnamese JSON with the Python scripts (`scripts/send.py`), not `curl`, which mangles UTF-8.
- Fault switches live in Redis (`faults:config`) and every process caches them for 1 second; wait before asserting.
- Integration fixtures route mock agents in-process; the broker wrapper hides its HTTP client behind `_inner`.
