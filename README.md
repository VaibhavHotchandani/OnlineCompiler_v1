# Codeflow — Full-stack online compiler

The previously supplied HTML/CSS/vanilla JavaScript frontend plus a Node.js/Express backend, MySQL, Redis, BullMQ and Judge0. No React, MongoDB, or separate language-runtime code on your Express server. Existing frontend API routes are matched. The UI is in live mode and requires sign-in for private execution/history/snippet operations.

## Quick start (Windows + VS Code + MySQL Workbench)

### 1. Requirements

- Node.js 20+ (22 LTS or newer recommended), npm
- MySQL Server 8.x running locally; Workbench is only a client, not a database server
- Redis 7+ (Docker Desktop is an easy option, or a compatible hosted Redis service)
- An authorized Judge0 CE API endpoint and any required API credentials. Hosted plans may charge for submissions and polling. Confirm the price, quota and provider's isolation settings before using it. Never send secrets in submitted code.

Open this folder in VS Code and run in PowerShell:

```powershell
npm install
Copy-Item .env.example .env
```

Package versions are declared in package.json; npm creates package-lock.json on successful installation. Commit that lockfile, but not .env. Installation was not possible in the generation environment due to registry DNS access, so no generated lockfile is included.

### 2. Create the MySQL database

In Workbench, connect to your local server as an administrator and execute the following. Replace `YOUR_UNIQUE_PASSWORD` with a strong password and use the same password in `.env`.

```sql
CREATE DATABASE IF NOT EXISTS codeflow CHARACTER SET utf8mb4;
CREATE USER IF NOT EXISTS 'codeflow'@'localhost' IDENTIFIED BY 'YOUR_UNIQUE_PASSWORD';
GRANT ALL PRIVILEGES ON codeflow.* TO 'codeflow'@'localhost';
```

If you already have this user, `CREATE USER IF NOT EXISTS` will not change its password. Use your existing password or change it intentionally. Local host matching varies by MySQL installation; check the exact access error and grant the required local host only. Do not use an administrative account in a public deployment. The schema-specific grant is convenient for development; restrict runtime permissions to SELECT, INSERT, UPDATE, DELETE in production after applying schema migrations separately.

Edit `.env`:

```dotenv
DB_HOST=127.0.0.1
DB_PORT=3306
DB_USER=codeflow
DB_PASSWORD=YOUR_UNIQUE_PASSWORD
DB_NAME=codeflow
```

Then create the tables:

```powershell
npm run db:init
```

Alternatively, open `database/schema.sql` in Workbench, run `USE codeflow;`, then execute the schema. It creates four tables: users, sessions, snippets and submissions. It does not drop existing records. This is a new schema, not a migration for an existing database with differently named columns.

### 3. Start Redis

Option A (recommended for local Windows development if you have Docker Desktop): open Docker Desktop, wait for its engine to start, and execute:

```powershell
docker compose up -d redis
docker compose exec redis redis-cli ping
```

Expected: `PONG`. The included compose.yaml runs Redis with append-only persistence, `noeviction`, a persistent volume and a loopback-only port. No Redis container is needed if your Redis server is already running. Use `docker compose stop redis` to stop this service. Do not use `down -v` unless you intentionally want to delete stored queue data.

Option B: use a managed Redis instance that supports BullMQ's Lua scripts, blocking connections, Redis commands, persistence and `noeviction`. Copy the full Redis connection URL including authentication and TLS if required. Do not expose a local unauthenticated Redis to the public internet.

```dotenv
REDIS_URL=redis://127.0.0.1:6379
```

or `rediss://...` for a TLS-enabled hosted instance. URL-encode reserved characters in a password. Keep the URL secret. `CACHE_REDIS_URL` is optional: blank uses the same Redis server; configure a separate instance if you need eviction for caches. BullMQ is installed by `npm install`; it is not another service or account. Rate limiting and queue keys use the main Redis instance.

### 4. Configure OnlineCompiler.io

Set `ONLINECOMPILER_API_KEY` and `JUDGE0_URL=https://api.onlinecompiler.io/api/judge0` in `codeflow-full/.env` for local development. Both the server and worker load the `.env` beside `server.js`. Environment variables set by the shell or hosting platform take precedence. The OnlineCompiler IDs are defined in `src/config/env.js`. Remove obsolete `JUDGE0_*_ID` overrides and run `npm run check` to verify the live catalog. The provider applies the lower of the CPU and wall time settings and enforces its own sandbox limits. The Judge0-compatible endpoint cannot lower the provider's default memory limit. [OnlineCompiler Judge0 API reference](https://onlinecompiler.io/docs/judge0)

### 5. Check your connections

```powershell
npm run check
npm test
```

`check` verifies MySQL schema access, Redis PING, the eviction policy when Redis permits `CONFIG`, and the configured IDs against OnlineCompiler's public catalog. `test` uses mocks for provider and infrastructure failures. Both commands use zero compiler submissions.

### 6. Run two Node.js processes

Terminal 1:

```powershell
npm start
```

Terminal 2 (same project directory):

```powershell
npm run worker
```

Open http://localhost:3000 (not the HTML file directly or a different Live Server port). Signup, go to Playground, select C++ or Python, and run the prefilled addition program with input `10 20`. Expected stdout is `30`. If you change the web port or host, update both PORT and APP_ORIGIN as appropriate. For public deployment, set APP_ORIGIN to the HTTPS URL, COOKIE_SECURE=true, NODE_ENV=production and configure TRUST_PROXY_HOPS only to match your trusted reverse proxy.

The `/api/health` endpoint checks MySQL and access to the queue. The smoke test also checks the live catalog. Use an actual submission to verify worker and provider readiness.

Run the read-only smoke against the running server. The compiler smoke also requires the worker and creates one test account with five submissions. Adding `--provider-errors` adds three submissions for a compilation error, a runtime error, and a timeout.

```powershell
npm run smoke -- --read-only
npm run smoke -- --compiler --provider-errors
```

The default `npm run smoke` script exercises account and snippet operations with two new test accounts. Its `--execute` flag also runs one Python submission.

### Render free-tier preview

Use the `codeflow-full` project directory with build command `npm ci` and start command `node scripts/start-all.js`. This runs Express and the BullMQ worker in one free Web Service. Configure `/api/health` as the health check. Set `NODE_ENV=production`, `APP_ORIGIN` to the service's HTTPS origin, `COOKIE_SECURE=true`, and `TRUST_PROXY_HOPS` according to the actual trusted proxy topology. Use Render's `PORT` and set the existing TiDB, Valkey and OnlineCompiler environment variables in the service settings. For same-region Render services, use the internal Valkey URL. [Render Web Services](https://render.com/docs/web-services) · [Render Key Value](https://render.com/docs/key-value)

The free Web Service spins down after 15 minutes without inbound traffic, so the co-located worker sleeps too. Render's standalone background workers require paid compute. Free Key Value has no persistence. A restart can lose BullMQ jobs, cached values and rate-limit counters. TiDB retains submission history. Start with report-only `npm run reconcile` if jobs disappear. A submission with a persisted provider token can resume polling when BullMQ still has the job. A job interrupted before the token was saved can require manual resubmission. [Render free instance limitations](https://render.com/docs/free) · [Render deployment lifecycle](https://render.com/docs/deploys)

## Architecture: who talks to whom?

```text
Browser (public/js/api.js)
        | HTTP POST /api/compile
        v
Express (server.js -> src/app.js)
        | auth, rate limiter, validation
        | compiler.controller.js -> compiler.service.js
        +---- mysql2 -> MySQL: INSERT submission, get ID
        +---- BullMQ Queue.add({submissionId}) -> Redis
        | HTTP 202 Accepted with submissionId
        v
Browser polls GET /api/submissions/:id -> Express -> MySQL

Redis <---- BullMQ Worker in execution.worker.js (separate Node process)
                                  | mysql2 -> MySQL: read code, mark processing
                                  | judge0.service.js -> HTTP POST to Judge0
                                  | Judge0 -> token -> store in MySQL
                                  | judge0.service.js -> HTTP GET until final
                                  | Judge0 -> output, errors, time, memory
                                  +---- mysql2 -> MySQL: save result

Express -> Redis client: cache supported languages (cache-aside, TTL)
Express -> Redis rate-limit store: atomic request counters
```

- **BullMQ** is a library, not a standalone server. Queue and Worker share `QUEUE_NAME` and `REDIS_URL`. Express adds the job; BullMQ persists it in Redis; the worker claims it.
- **Redis** stores queue data, cache data and rate limit counters in separate key namespaces. Cache entries expire; queue data must not be evicted. Raw program output is not cached because arbitrary programs can be nondeterministic.
- **Judge0** actually compiles and executes code in its own infrastructure. It has its own queue. BullMQ is an additional application-side queue that controls outgoing work, concurrency and job lifecycle. Judge0 does not access Codeflow's MySQL or Redis.
- **MySQL** stores permanent application data. Express creates a row; the worker reads source and updates that same row. Polling reads the row from MySQL, checking ownership. Source code is not duplicated in the BullMQ job payload.
- **Two Node processes** provide independent restarting and scaling. A single Node process could also perform both responsibilities. The codebase is a modular monolith, not microservices.

## Backend file map

| File | Role |
|---|---|
| server.js | Checks services, starts Express, handles shutdown |
| src/app.js | Express middleware, route registration and static frontend |
| src/config/env.js | Reads environment settings and validates basic ranges |
| src/config/db.js | Shared MySQL pool configuration (each process creates its own pool) |
| src/config/redis.js | Redis connection factory |
| src/routes/*.routes.js | Endpoint mapping and middleware |
| src/controllers/*.controller.js | HTTP request parsing and JSON responses |
| src/models/*.model.js | Prepared SQL queries and ownership checks |
| src/services/compiler.service.js | Creates submission and enqueues job |
| src/queues/execution.queue.js | BullMQ producer |
| src/workers/execution.worker.js | BullMQ consumer, job retries and concurrency |
| src/services/execution.service.js | Worker business logic: read, submit, poll, persist |
| src/services/judge0.service.js | HTTP adapter, Base64 encoding/decoding, execution limits |
| src/services/cache.service.js | Redis cache-aside and TTL |
| src/middleware/rateLimit.middleware.js | Redis-backed rate-limit middleware |
| src/middleware/auth.middleware.js | Loads authenticated session |
| src/middleware/origin.middleware.js | Same-origin mutation checks |
| src/middleware/error.middleware.js | Consistent JSON errors |
| src/utils/validation.js | Input validation |
| src/utils/password.js | Node built-in scrypt salted password hashes |
| database/schema.sql | MySQL tables, foreign keys, indexes |
| scripts/ | Setup, checks, smoke tests, manual recovery |
| tests/ | Dependency-free unit tests |

## API endpoints

All JSON API requests are same-origin; sign in for authenticated routes. Auth uses opaque random HTTP-only cookies and hashed session tokens stored in MySQL. No JWT or refresh-token implementation is needed for this design. The frontend was built for cookie auth. Sign-up signs in the new user automatically. Logout revokes the server-side session. Passwords are hashed using built-in scrypt instead of bcrypt; no passwords are stored in the browser's auth state. Password reset/email verification are not implemented.

| Method | Endpoint | Access / purpose |
|---|---|---|
| GET | /api/health | Public health |
| POST | /api/auth/register | Public register |
| POST | /api/auth/login | Public login |
| POST | /api/auth/logout | Revoke session |
| GET | /api/auth/me | Auth current profile |
| POST | /api/compile | Auth; queue code, return 202 |
| GET | /api/languages | Public; cached provider language list |
| GET | /api/submissions | Auth; history; ?limit=20&before=42 |
| GET | /api/submissions/:id | Auth owner only; status + result |
| GET | /api/snippets | Auth; ?limit=20&before=42 |
| POST | /api/snippets | Auth; save |
| PUT | /api/snippets/:id | Auth owner; edit |
| DELETE | /api/snippets/:id | Auth owner; delete |
| POST | /api/snippets/:id/share | Auth owner; return share token |
| DELETE | /api/snippets/:id/share | Auth owner; revoke token (API only) |
| GET | /api/share/:token | Anyone with token; view snippet |

Program payload:

```json
{"title":"Sum","language":"python","code":"print(sum(map(int,input().split())))","input":"10 20"}
```

`POST /api/compile` returns e.g. `{"submissionId":42,"status":"queued"}` (HTTP 202). The browser polls every 2 seconds, stopping at success/error or after 4 minutes. A long-running job can finish after polling stops; refresh Activity. The worker independently polls Judge0 with a separate provider token and a bounded timeout. Status endpoint returns `status: queued | processing | success | error`, `detail`, `stdout`, `stderr`, `compile_output`, `executionTime` (seconds), `memoryUsed` (KB) and the stored program metadata. The frontend receives the application submission ID, not the private Judge0 token.

The list endpoints support ID cursor pagination, newest-created first, default 100. Existing frontend loads the latest 100 items and filters locally; pagination controls and total-count statistics across all history are not included. Share links expose the current snippet (including input) until revoked or deleted; edits are visible at the same link. Do not share secrets or personal data.

## Limits, retries and trade-offs

- `WORKER_CONCURRENCY=3`: three active async jobs per worker process, not three threads. The provider controls actual execution parallelism. Multiple workers multiply this concurrency.
- `PROVIDER_JOBS_PER_MINUTE=10`: BullMQ's queue-wide job-start limiter, NOT a hard cap on every HTTP request. Polling and language lookups also consume API quota. Configure conservatively for your actual provider and billing plan.
- `COMPILE_LIMIT_PER_MINUTE=10`: per authenticated user, server-side Redis-backed limit. Auth endpoints are limited by IP; general API limit is 300 requests/minute/IP. The general limit can affect many users behind one shared IP; tune before deployment. Rate-limit storage failure fails closed (API requests return service errors); login is not independent of Redis in this configuration.
- `MAX_PENDING_PER_USER=3`: enforced in a MySQL transaction locking the user row. `MAX_QUEUE_JOBS=200` is a soft admission check, not an atomic global bound. The queue is not unlimited and does not increase Judge0's capacity.
- Upstream HTTP requests default to 10 seconds. The worker polls by saved token every 1.5 seconds while the provider reports in-progress, within a 45-second window per BullMQ attempt. Transient GET failures back off, and token polling can resume across up to three BullMQ attempts. The browser polls for up to four minutes and directs the user to Activity if queueing or retries take longer. A failed or ambiguous POST requires manual resubmission. Compilation, runtime and time-limit outcomes are stored as terminal results.
- MySQL and Redis writes are not a distributed transaction. A crash between writes or Redis data loss can leave orphaned submissions. Use `npm run reconcile` to report records older than ten minutes whose queue job is missing or terminal; stop Express/workers before `npm run reconcile -- --apply` to mark them failed. A production system would add an outbox/reconciler and stronger end-to-end idempotency.
- Redis persistence is enabled for the included local Redis container. Keep `noeviction` for queue storage; if cache needs evictions, use a different Redis instance. For public deployments, add proper access controls, TLS, resource monitoring, backups, dependency auditing and load testing using a mock execution provider (do not flood a hosted service). Expired session rows should be periodically deleted with `DELETE FROM sessions WHERE expires_at < UTC_TIMESTAMP();`.
- This is the complete backend for the existing compiler frontend, including auth, snippets, history, queue, rate limiting and caching. The separate optional mini-LeetCode feature (problem authoring and hidden test-case grading), real-time SSE, analytics and production cloud deployment are not implemented. No new frontend framework or design overhaul was added.

## Troubleshooting

| Symptom | Check |
|---|---|
| `ER_ACCESS_DENIED_ERROR` | DB user/password/host in .env and MySQL grants |
| `ER_NO_SUCH_TABLE` | Run npm run db:init against correct DB_NAME |
| `ECONNREFUSED` port 6379 | Start Redis; check REDIS_URL |
| Signup works but Run says Judge0 not configured | Fill JUDGE0_URL, restart server and worker |
| Judge0 HTTP 401 / 403 | API key, plan, host, auth token |
| Judge0 HTTP 422 | Verify language mapping and permitted resource limits with provider |
| Judge0 HTTP 429 | Provider limit; reduce worker job starts/concurrency or adjust plan |
| Submission stays queued | Run worker; ensure same Redis URL and queue name; check worker logs |
| Cross-origin request blocked | Use exact APP_ORIGIN and open Express URL, not Live Server |
| Sign-in does not persist on localhost | COOKIE_SECURE=false for local HTTP only |

## Validation performed before packaging

- All JavaScript files passed `node --check`.
- Local unit tests cover validation, passwords, pagination and worker orchestration (no network/database dependencies).
- Package registry DNS was unavailable, so npm dependency installation, MySQL/Redis integration, browser testing and live Judge0 execution could not be run in the generation environment. Use npm run check and npm run smoke locally. Do not treat this as a production-audited system.

References: [BullMQ connection guide](https://docs.bullmq.io/guide/connections), [BullMQ production guide](https://docs.bullmq.io/guide/going-to-production), [Judge0 CE API documentation](https://ce.judge0.com/docs), [Redis Windows Docker installation](https://redis.io/docs/latest/install/install-redis/install-redis-on-windows/).
