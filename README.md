# LogEssential

LogEssential is a local security operations workspace. Follow an event from ingestion to normalized log, detection rule, alert, investigation, archived evidence and report. The React client and FastAPI server retain the existing LogSentinel API identifiers, configuration and database paths.

[Architecture and data flow](docs/architecture.md) · [Upgrade, benchmarks and recovery](docs/LogEssential.md) · [Screenshot gallery](docs/screenshots/README.md) · [Changed files](docs/changes.md)

![Security overview showing synthetic data](docs/screenshots/1366-dashboard.png)

## Start on Windows

Use two PowerShell windows in the project root. The existing environment already contains the local SQLite dependencies. For a new checkout, see the setup section below.

Start the API in the first window.

```powershell
.\backend\.venv\Scripts\python.exe -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000
```

Start the client in the second window.

```powershell
Set-Location .\frontend
npm.cmd run dev -- --host 127.0.0.1 --strictPort
```

Open [LogEssential](http://127.0.0.1:5173/) and sign in with an existing account. The Vite development server proxies both the API and WebSocket. [FastAPI's interactive reference](http://127.0.0.1:8000/docs) runs on port 8000. Stop the two processes with Ctrl+C.

Use **Ctrl+K** for commands and event lookup. **Latest day** shows the UTC day containing the newest dated record. Select a rolling window for current activity. The source graph shows shared accounts or IPs. Select a system to inspect its events. In Settings, switch between Balanced, Cinematic and Performance modes.

## Set up a new checkout

With Python and Node installed, run these commands once in a clean project directory.

```powershell
python -m venv backend\.venv
.\backend\.venv\Scripts\python.exe -m pip install -r .\backend\requirements.txt
npm.cmd --prefix frontend ci
```

Start the servers as above. New databases start empty by default. The registration form creates an analyst or viewer. An administrator must be provisioned separately for a fresh non-demo deployment. Use the local synthetic fixture only with a disposable database, vault and model directory. See [isolated demonstrations](docs/LogEssential.md#isolated-demonstrations).

The default database is `backend/data/logsentinel.db`. The API reads environment variables and the root `.env`. Keep existing storage settings intact. Without a configured `JWT_SECRET_KEY`, each server process generates its own key, so restarting it signs users out. Supply a private stable key through your environment for persistent sessions. Never put it in Vite variables.

## Development checks

```powershell
.\backend\.venv\Scripts\python.exe -B -m pytest -q -p no:cacheprovider
npm.cmd --prefix frontend run build
```

Tests use disposable SQLite, evidence and model paths. The production frontend build includes TypeScript checks. PostgreSQL and Nginx configuration is available in `docker-compose.yml`. See the [validation notes](docs/LogEssential.md) before deployment.
