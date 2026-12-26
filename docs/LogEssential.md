# LogEssential upgrade and verification

22 December 2026 · [Run locally](../README.md#start-on-windows) · [Architecture](architecture.md) · [Screenshots](screenshots/README.md) · [All changed files](changes.md)

## Analyst workflow

- The public site and sign-in page use a custom animated mark, a pointer-responsive projected sphere, a local sample terminal on the home page and immediate authentication. The brand reveal runs alongside the form. There is no artificial access delay.
- A shared workspace supplies collapsible navigation, mobile menus, notification counts, a connection indicator, UTC date controls and account settings. Press **Ctrl+K** or **Cmd+K** to search events, incidents and alerts, change the time range, navigate, or choose a display preference. Use arrow keys, Enter and Escape.
- The overview combines lifetime and current totals, interval activity, anomaly counts, severity, linked alerts, source risk and investigations. Select a topology node or use the source selector. Zoom, pan and follow the event link. The data carries no geographic coordinates, so this graph uses source relationships. The sign-in sphere is decorative.
- Log Explorer combines server pagination, a virtualized table, debounced search, multi-select filters, keyboard navigation, configurable columns, a masked JSON inspector and copy controls. Pause the view while investigating. The new-event counter reflects ingested batches and can include records outside the current filters.
- Threat radar supports acknowledgement and false-positive decisions. Incident timelines expose timestamps, recorded rules, model scores, related alerts and evidence. Compare events with a reference timestamp and review status history. AI insights separates hypotheses from the underlying log records. The evidence vault checks both stored copies. Reports offers incident PDFs and SIEM downloads.
- Sources, parser studio, upload, user roles, settings, registration and error handling use the same design system. Role management is in Settings for administrators. Original API route names, token storage key, database filenames, model and export identifiers remain compatible. [Data semantics and contract changes](architecture.md) include the new WebSocket handshake, query parameters and nullable measurements.

## Runtime and dependencies

The inspected client used Node 26.13.1, npm 11.20.0, React and React DOM 18.3.1, React Router DOM 6.30.6, TypeScript 5.9.3, Vite 5.4.21, Tailwind 3.4.19, Framer Motion 15.0.3, Recharts 2.15.4 and Lucide React 0.460.0. The existing class helpers were clsx 2.1.1 and tailwind-merge 2.6.2.

The Python environment used Python 3.15.2, FastAPI 0.165.2, SQLAlchemy 2.1.10, Pydantic 2.14.4, Uvicorn 0.56.0, python-multipart 0.0.34, PyJWT 2.15.1, argon2-cffi 25.1.0, ReportLab 5.1.3, scikit-learn 1.9.1, pandas 3.1.2, NumPy 2.5.5, pytest 9.2.0, HTTPX 0.29 and websockets 17.4.

| Addition | Reason |
| --- | --- |
| `@fontsource-variable/space-grotesk` 5.3.1 | Local heading font |
| `@fontsource-variable/inter` 5.3.2 | Local UI and body text |
| `@fontsource-variable/jetbrains-mono` 5.3.1 | Local technical values and logs |
| `psycopg[binary]>=3.2,<4` | Declared the driver used by the PostgreSQL Compose URL. SQLite needs no driver install. The driver was not installed in the local virtual environment. |

Playwright Core 1.66.1, Lighthouse 13.9.1, Biome 2.6.11, Ruff 0.17.8 and Prettier 3.10.3 were kept outside the application in `%LOCALAPPDATA%\LogEssential-review`. The runtime gained no WebGL or second animation framework.

## Benchmarks

The baseline used the workspace before edits. Both builds used Vite production output with gzip from a local same-origin FastAPI test host, a fresh temporary SQLite database, vault and model, 19 synthetic events, 12 registered sources and four incidents. Login was measured first in a new headless Chrome instance. Dashboard followed in the same browser with storage preserved and a test login, so shared files could be cached. The dashboard byte count is a warm navigation measurement.

The machine ran Windows 11 build 26300 on an Intel Core i3-N305 with about 7.75 GiB reported RAM. Chrome 159.0.8154.110 and Lighthouse 13.9.1 used a 1366 × 800 viewport at device scale 1 with provided network and CPU conditions. These local measurements are individual runs. Machine load and browser caching affect results. The hardware was not constrained to 4 GB.

| Route | Performance | Accessibility | LCP | CLS | Total blocking time | Transferred |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Sign-in | 100 → 96 | 75 → 100 | 493 → 803 ms | 0 → 0.000002 | 0 → 151 ms | 144,324 → 253,359 B |
| Dashboard | 99 → 100 | 93 → 100 | 380 → 461 ms | 0.02648 → 0.00186 | 105 → 77 ms | 127,676 → 18,767 B |

All arrows compare the baseline with the last production build. The initial JavaScript entry decreased from 398.74 kB to 175.96 kB before gzip. The shared UI chunk still contributes 190.58 kB when requested. The overview uses SVG and defers the 381.38 kB Recharts and AI insights chunk until needed. Three local Latin variable fonts add about 111 kB. First login transferred more data and took longer to reach its largest paint. The dashboard required less transfer after login. Its largest paint was also slower in the final run. The local development servers were running in the background during the final audit. Neither transfer figure measures the entire application.

## Verification

- TypeScript standalone checks and `npm.cmd run build` passed. Biome found no error-level diagnostics across 32 source files. Ruff passed the E4, E7, E9 and F rule sets. There was no built-in lint script.
- **19 pytest cases passed**, including all five existing cases. The new suite covers all six rolling periods, custom UTC boundaries down to microseconds, undated events, masked fields and notes, severity alignment, measured partial parsing, byte-preserving archives, WebSocket authentication and notifications, history and XML. Starlette emitted one HTTPX test-client deprecation warning.
- Playwright exercised 13 routes plus the missing-page view at 360, 390, 768, 1024, 1366, 1440 and 1920 CSS pixels. The visual pass looked for page overflow, errors and failed requests. A horizontal scroll area inside the log table keeps technical columns readable. The [gallery](screenshots/README.md) contains desktop and mobile captures using synthetic data.
- Browser interaction checks covered sign-in and sign-out, sidebar controls, custom and rolling time ranges, topology selection and zoom, Ctrl+K, filters, saved preferences, JSON detail, 248 incoming events while paused, resume, pagination, forced disconnect and reconnect, incident status, timeline comparison, parser testing, ingestion, evidence verification, three downloads, visual modes, viewer permissions and mobile navigation. One socket opened during normal SPA navigation. A second appeared after the deliberate disconnect.
- A separate test delayed the analytics response, returned an intentional 503, observed the loading and error states, then retried successfully. A two-second login sample recorded 121 animation-frame callbacks and 40 canvas redraws in Balanced mode. Reduced motion recorded zero additional canvas redraws. The decorative effect uses a lower update cadence than the browser frame loop to conserve resources.
- A short stream of 45 additional synthetic ingestions kept 23 log rows mounted. Chrome's used JavaScript heap after forced collections measured 5.4, 6.7, 7.3 and 7.3 MiB at the start and after each 15 ingestions. This short sample cannot establish long-term memory stability, field INP or sustained frame rate.
- The ordinary browser workflow reported no uncaught page errors or unexpected HTTP failures. Rapid full-document navigations during the screenshot sweep sometimes logged Windows asyncio connection resets on test-server teardown. The separate in-app disconnect and reconnect test passed.
- Starting the local API created the two empty tracking tables. A read-only comparison before and after startup matched all pre-existing rows across eight tables, all four vault files and the saved model. Browser writes and automated tests ran against separate disposable fixtures.

## Deployment limits

Docker was unavailable. The PostgreSQL driver, PostgreSQL runtime, production Nginx proxy, physical 4 GB hardware and physical mobile devices were not exercised. The database schema and Compose settings were updated, but the runtime checks used SQLite. Large-scale query performance, multi-worker live fan-out and real-world model accuracy remain unverified. The built-in model baseline is synthetic.

Review public analyst self-registration, any existing demo accounts, browser token storage, deployment credentials and data-retention policy before allowing access beyond localhost. The privacy control can be disabled by authenticated users. Free text can contain identifiers that heuristic masking cannot recognize. Review exported material before sharing.

## Isolated demonstrations

Normal startup does not seed demo users or example logs. To demonstrate the shipped synthetic fixtures, use a **separate PowerShell window** in the project root with the ordinary API stopped. These values are scoped to that window. Close it when the demo ends. The existing database, evidence directory and trained model remain separate.

```powershell
$demo = Join-Path $env:TEMP ("LogEssential-" + [guid]::NewGuid())
New-Item -ItemType Directory -Path $demo | Out-Null
$env:DATABASE_URL = "sqlite:///" + (Join-Path $demo 'demo.db').Replace('\','/')
$env:EVIDENCE_VAULT_DIR = Join-Path $demo 'vault'
$env:MODEL_PATH = Join-Path $demo 'test.pkl'
$env:DEMO_MODE = 'true'
$env:JWT_SECRET_KEY = (& .\backend\.venv\Scripts\python.exe -c "import secrets; print(secrets.token_urlsafe(48))")
.\backend\.venv\Scripts\python.exe -B -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000
```

The sample accounts are defined in `backend/app/seed.py`. Use them only on isolated fixtures. Use the [standard frontend command](../README.md#start-on-windows) and sign in in a separate browser profile.

## Recovery

The workspace had no initialized Git repository. Before editing, a verified 82-file source checkpoint was created at `%LOCALAPPDATA%\LogEssential-review\source-before-20261222.zip`. It excludes secrets, databases, vault content, trained models, virtual environments, generated dependencies, build products and the old archive. This is a code checkpoint only.

Stop servers before switching versions. Extract to a fresh directory for comparison.

```powershell
$backup = Join-Path $env:LOCALAPPDATA 'LogEssential-review\source-before-20261222.zip'
$restore = Join-Path $env:LOCALAPPDATA ("LogEssential-review\restored-" + [guid]::NewGuid())
Expand-Archive -LiteralPath $backup -DestinationPath $restore
Get-ChildItem -LiteralPath $restore
```

Keep the upgraded workspace intact until you have reviewed the restored tree. To run the old code independently, use the restored directory with its own virtual environment, `npm.cmd --prefix frontend ci` and isolated data settings. To restore in place, save any newer work first, compare the [source inventory](changes.md), restore the old versions of modified files and move the listed additions aside. Reinstall the matching dependencies and rebuild. Leave local secrets, models, existing tables and evidence in place. The old code does not need the two tracking tables removed. Its default seeding behavior differs, so keep it away from the live database during validation.
