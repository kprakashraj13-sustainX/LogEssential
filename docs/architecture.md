# LogEssential architecture

The browser runs React 18 and TypeScript. React Router loads each feature as a separate entry point within a shared workspace. The API uses FastAPI and SQLAlchemy with local SQLite or PostgreSQL. The model runs in the API process. LogSentinel identifiers remain in storage, API metadata, export records and internal names to preserve compatibility.

## Event flow

1. An analyst or administrator submits a text file to `POST /api/logs/upload` or text to `POST /api/logs/ingest`. A 10 MiB content limit applies. The parser handles JSON, NDJSON, CSV, XML, Syslog and saved regular expressions.
2. The ingestion service hashes the original bytes. Each accepted batch gets a new vault file and a `raw_evidence` row. The service records the encoding and parser counts in `parse_outcomes`. Verification compares the database representation and vault file independently with the stored digest. This can detect mismatches, but persistent storage permissions and chain-of-custody records remain deployment responsibilities.
3. The normalizer maps fields into an OCSF-style subset for authentication, network, file/data and process activity. The application preserves its existing class and severity identifiers. It does not validate against the entire OCSF standard.
4. The existing Isolation Forest and deterministic rules calculate risk. The model uses event timing, failure status, severity, external addresses, ports and sensitive operations. Correlation uses available account, IP or system identifiers. The UI distinguishes observations, potential explanations and analyst decisions. A high risk score alone cannot establish that an attack occurred.
5. On commit, the backend sends a batch notification through `/ws/alerts`. Authenticated pages refresh relevant queries. The UI batches notifications for 600 ms, remembers the last 256 evidence IDs and polls visible live queries every 30 seconds. The log table renders up to 23 rows per 200-record page. Server queries accept a maximum page size of 500 logs.
6. Investigators can inspect related events in chronological order, compare timestamps, follow evidence links, update incident status and export a PDF. `incident_changes` records status updates going forward. The UI shows the newest 100 entries. SIEM downloads use the latest 250 events across all dates.

## Time and analytics

The dashboard and log explorer accept `period=15m|1h|6h|24h|7d|30d|latest|custom`. Pass ISO timestamps in `start` and `end` for custom queries. The start is inclusive and the end exclusive. Times without an offset are interpreted as UTC. The overview API defaults to the last 24 hours when no parameters are supplied. The UI explicitly selects `latest` to support investigations of older datasets.

The database aggregates by event time and returns at most 60 intervals, 50 ranked source rows, six recent alerts and four top open investigations. Topology examines up to 16 of those sources. Edges mean a shared actor or source IP in the time window. They convey neither physical network connections nor geography. Source counts use registered status. The source view separately highlights stale activity. The lifetime log total and the current alert and incident queues remain independent of event time.

New events without reliable timestamps use a reserved year-one timestamp to respect the existing non-null schema. The API returns a null timestamp, excludes them from timed windows and supports `undated=true`. Historical timestamps that were previously inferred cannot be reconstructed from the normalized table alone.

Parsing success uses ingestion time. The rate is parsed records divided by attempted records in measured, archived batches. For Syslog this counts recognized headers, and for custom parsers it counts matched lines. Structured imports count accepted records. Rejected requests are outside this denominator. Without measured attempts the API returns null and the UI shows **Unavailable**. An old event day may have no ingestion measurements even if the events were imported today.

## Contracts and access

- `/api/auth` retains bearer authentication and existing admin, analyst and viewer roles. The server checks permissions on writes. The navigation hides unauthorized tools. Public self-registration still allows analyst or viewer access.
- `/api/logs` retains single-value filters and adds repeated `sources` and `severities`, direct `id` lookup, time bounds and undated records. The UI saves only column, severity and anomaly preferences for the log table.
- `/api/incidents` and `/api/incidents/alerts/all` support search, lookup and pagination. Use `/api/incidents/{id}/timeline` for events and `/api/incidents/{id}/history` for analyst status history.
- The UI supplies `X-Privacy-Shield` for reads and downloads. Masking covers structured accounts, addresses, selected free text and report fields. It hides original evidence and saved parser samples in protected views. Legacy clients should explicitly request masking, especially on exports and evidence detail. The shield is an optional presentation control. It cannot guarantee redaction of arbitrary payloads.
- Browser WebSockets must have an allowed origin and send `{"token":"<access token>"}` in the first JSON message within eight seconds. The server checks token validity and the active account before subscribing and closes expired sessions. Clients retry interrupted connections with backoff. Broadcasts are process-local. Multiple workers would require shared fan-out.
- The configured database, vault and model remain authoritative. On first start the SQLAlchemy lifespan creates missing tables. No historical backfill or database reset is needed. Demo seeding requires `DEMO_MODE=true`.
