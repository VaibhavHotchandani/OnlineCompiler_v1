# Codeflow — frontend

A responsive, dependency-free HTML/CSS/JavaScript frontend for an online code compiler. No React, build tools, external fonts, or CDN dependencies.

## Run locally (Node 18+)

Extract the ZIP, open a terminal in `codeflow-frontend` and run:

```sh
npm start
```

Open http://localhost:3000. No `npm install` is needed. If port 3000 is already in use, in PowerShell run `$env:PORT=3001; npm start`.

The preview server only serves static files. Demo mode simulates the supplied addition examples; it does **not** compile arbitrary code. It does not invent runtime/memory data. Demo profiles are not authentication: use dummy credentials. Drafts, snippets, history and demo share links are stored locally in this browser. Do not store secrets or use demo mode for real accounts.

## Features

- Playground with five languages, line numbers, keyboard indentation, custom input, output/error views and execution status.
- Ctrl+Enter to run, Ctrl+S to save; auto-save drafts, copy/download code.
- Library: save, edit, reopen, search, filter, delete and share snippets.
- Activity: execution history, status filters and recent runs.
- Login/signup/profile screens; dark/light mode; mobile layout; accessible dialogs and notifications.

## Connect to your existing Node/Express backend

Copy the contents of `public/` into your existing project's static public folder (back up any existing files first). Serve it with `express.static`, ideally on the same origin as your API. For instance, from a server file in your project root:

```js
const path = require('path');
app.use(express.static(path.join(__dirname, 'public')));
```

Edit `public/js/config.js`:

```js
demoMode: false,
apiBase: '', // same origin, or your actual API base URL
```

All network calls are centralized in `public/js/api.js`. Because your backend source was not supplied, the following is an **assumed API contract**, not a claim of exact compatibility. Adjust the route map, payloads, and normalizers as needed. The default authentication adapter assumes HTTP-only cookie sessions (or a JWT in a cookie). For cross-origin requests configure CORS with your exact frontend origin and credentials; implement CSRF protection for cookie-authenticated mutations. For bearer JWT authentication, adapt the request helper to use your chosen secure token flow. Never put API secrets or Judge0 keys in frontend code.

### API contract

All response bodies are JSON unless status 204. Arrays can be returned directly or wrapped in `{data: [...]}`, `{submissions: [...]}`, `{snippets: [...]}`, or `{items: [...]}`.

| Method | Endpoint | Request / response |
|---|---|---|
| POST | `/api/compile` | `{title, language, code, input}` → immediate result or `{submissionId, status:'queued'}` |
| GET | `/api/submissions/:id` | Poll job status and result |
| GET | `/api/submissions` | Array of past runs |
| GET | `/api/snippets` | Array of snippets |
| POST | `/api/snippets` | `{title,language,code,input}` → saved snippet with ID |
| PUT | `/api/snippets/:id` | Same fields → updated snippet |
| DELETE | `/api/snippets/:id` | 204 or JSON |
| POST | `/api/snippets/:id/share` | `{token}` or `{url}` |
| GET | `/api/share/:token` | Shared snippet |
| POST | `/api/auth/register` | `{username,email,password}` → `{user}` if signed in, otherwise success |
| POST | `/api/auth/login` | `{email,password}` → `{user}` and set session cookie |
| GET | `/api/auth/me` | `{user:{id,username,email}}` or 401 |
| POST | `/api/auth/logout` | Clear session cookie |

Example finished result:

```json
{"id":42,"title":"Sum","language":"cpp","code":"...","input":"10 20","status":"success","stdout":"30\n","stderr":"","executionTime":0.012,"memoryUsed":12000,"createdAt":"2026-12-09T12:00:00Z"}
```

Language keys: `cpp`, `c`, `python`, `java`, `javascript`. Map them to your provider's supported language IDs on the backend. The adapter accepts several common snake_case aliases and Judge0-style status objects. Return plain text decoded from base64 on the server. Expected time is seconds and memory is KB; adjust formatting if your API differs. For BullMQ queue jobs, return a persistent submission ID and support GET polling. Rate-limit responses should use HTTP 429 and a useful message. The frontend does not enforce server rate limits. Keep validation, authorization, isolation, job recovery, rate limiting, and SQL access on the backend.

If the app is opened on a shared device, note that local draft data can remain after logout. Do not put credentials or secrets in source drafts.

## Files

```text
public/
  index.html         # All views, navigation, dialogs
  css/style.css      # Responsive design and theme
  js/config.js       # API routes, demo toggle, timeout settings
  js/api.js          # Network and demo adapters
  js/app.js          # UI rendering and interaction
  assets/logo.svg    # Original vector logo
preview.js          # Local static preview server
package.json
```
