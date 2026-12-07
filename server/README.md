# Incremental server

A small self-hosted server for Incremental. It keeps your data in one SQLite file, syncs it between your Macs, and gives integrations a REST API and an MCP endpoint. One server holds one person's data. Each device or integration gets its own API key, so you can revoke any of them.

The app works without it. Pick **This Mac** on first launch and everything stays on that Mac. Connect a server later and your local data is uploaded and merged.

## Run it

Every app release publishes a server image for Intel and ARM:

- `ghcr.io/nathansbird/incremental-server:latest`, the newest release
- `ghcr.io/nathansbird/incremental-server:0.3.0`, an exact version (also `0.3`)
- `ghcr.io/nathansbird/incremental-server:edge`, the newest commit on `main`

Use the server version that matches your app.

```bash
docker run -d --name incremental -p 8787:8787 -v incremental-data:/data \
  -e API_KEY=<key from the app> ghcr.io/nathansbird/incremental-server:latest
```

To build it yourself with Docker Compose, from this folder:

```bash
API_KEY=<key from the app> docker compose up -d
```

Or put `API_KEY=...` in a `.env` file next to `docker-compose.yml`.

With Node 24 or newer:

```bash
npm install
npm run build
API_KEY=<key from the app> npm start   # data in ./data, port 8787
```

The key comes from the app. On the connect screen, choose **My server** and click **Generate**, then **Copy**. Set that as the server's `API_KEY` variable and start or restart the server. Then enter the server's address (for example `http://localhost:8787`) and click **Connect**. The server never prints a key. If it starts with no `API_KEY` and no keys made with the CLI, it logs a warning and refuses every request.

Settings, all optional:

| Variable | Default | Meaning |
| --- | --- | --- |
| `PORT` | `8787` | Port to listen on |
| `INCREMENTAL_DATA_DIR` | `./data` (`/data` in Docker) | Where `incremental.db` lives. Back this folder up. |
| `API_KEY` | none | The key the app generated. Always accepted. |
| `TZ` | system | Time zone the server uses for "today" (backlog dates) |

## Railway

1. In the app, choose **My server**, click **Generate**, then **Copy**.
2. In Railway, create a project, then **New**, then **Docker Image**, and enter `ghcr.io/nathansbird/incremental-server:latest`.
3. On the service, add a volume mounted at `/data`. Without it, your data is lost on every deploy.
4. Under **Variables**, add `API_KEY` and paste the key.
5. Under **Settings**, then **Networking**, click **Generate Domain**. Railway sets `PORT` itself.
6. Back in the app, enter the `https://` domain and click **Connect**.

To update, redeploy the service. Railway pulls the image again.

Any host that runs a container works the same way. You need a persistent volume at `/data` and the `API_KEY` variable. Hosts that build from the repo instead can use `server/Dockerfile`, with the build context at the repo root.

## Keys

```bash
node dist/main.mjs keys create "MacBook"   # prints the new key, once, to your terminal
node dist/main.mjs keys list
node dist/main.mjs keys revoke <id>
```

In Docker, prefix these with `docker compose exec incremental`. Any valid key can also manage keys over HTTP (see below).

## Import from the old Postgres setup

Earlier versions of the app stored everything in Postgres. To move that data here:

```bash
node dist/main.mjs import-postgres "postgresql://user:pass@host:5432/db"
```

It refuses if the server already has data. `--force` replaces the server's data with what's in Postgres. Run it before connecting any app, then connect.

## REST API

Every route under `/v1` needs `Authorization: Bearer <key>`. Bodies and responses are JSON. Errors come back as `{ "error": "..." }`. Difficulty is always 1, 2, 5 or 10, and dates are `YYYY-MM-DD`.

| Method | Path | What it does |
| --- | --- | --- |
| GET | `/health` | Liveness, no key needed |
| GET | `/v1/status` | `{ instance, version }` |
| GET | `/v1/data` | The whole document |
| GET | `/v1/projects` | All projects |
| GET | `/v1/days?from=&to=` | Day summaries |
| GET | `/v1/days/:date` | One day: journals, tasks, score |
| POST | `/v1/days/:date/tasks` | `{ project, title, difficulty }`. `project` is an id or a name. 409 if the day is missing or closed. |
| PATCH | `/v1/days/:date/tasks/:id` | Any of `{ title, difficulty, done, skipped }` |
| DELETE | `/v1/days/:date/tasks/:id` | Remove a task |
| GET | `/v1/backlog` | Carried-over tasks |
| POST | `/v1/backlog` | `{ project, title, difficulty }` |
| DELETE | `/v1/backlog/:id` | Remove a backlog task |
| GET | `/v1/notes?project=&q=` | Notes, newest edit first |
| GET | `/v1/notes/:id` | One note |
| POST | `/v1/notes` | Any of `{ title, body, project, taskId }` |
| PATCH | `/v1/notes/:id` | Same fields. `null` detaches a project or task. |
| DELETE | `/v1/notes/:id` | Remove a note |
| GET | `/v1/keys` | Keys (never the secrets) |
| POST | `/v1/keys` | `{ name }`, returns the new key once |
| DELETE | `/v1/keys/:id` | Revoke a key |
| GET | `/v1/sync/pull?since=&limit=` | Sync: rows changed after a cursor |
| POST | `/v1/sync/push` | Sync: `{ rows }` to merge |

Edits made through the API and MCP reach the app on its next sync.

## MCP

The server is also an MCP server, at `/mcp` (Streamable HTTP, stateless). Its tools let an agent read days, journals, projects, the backlog and notes, add and update tasks, write notes, and post the morning brief (`post_brief`), which the app shows before centering when it's for that day.

Claude Code:

```bash
claude mcp add --transport http incremental https://your-server/mcp --header "Authorization: Bearer <key>"
```

Other clients: use the URL `https://your-server/mcp` and send the same `Authorization` header. Mint a separate key for each client so you can revoke it on its own.

## How sync works

Every record is stored as a row with a clock for each field. When two devices change the same record, each field keeps whichever write happened last, so an edit to a task's title on one Mac and ticking it done on another both survive. Deletions are kept as markers, so they sync too. Each change gets a sequence number, and the app asks for everything after the last number it has seen.
