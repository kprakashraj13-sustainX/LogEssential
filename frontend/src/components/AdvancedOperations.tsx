import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import {
  Activity,
  BrainCircuit,
  FileBarChart,
  FileUp,
  FolderLock,
  LayoutDashboard,
  Network,
  ScanSearch,
  Settings2,
  ShieldAlert,
  SquareTerminal,
  Workflow,
} from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { useData, useDebounce } from "@/hooks/useData";
import { usePrefs, modes } from "@/hooks/usePreferences";
import { ranges, Period } from "@/lib/utils";
import { Alert, Incident, Log } from "@/services/api";
import { Empty, Modal, State, fx } from "./ui/primitives";
export const links = [
  ["/dashboard", "Overview", LayoutDashboard],
  ["/logs", "Log explorer", SquareTerminal],
  ["/threats", "Threat radar", ShieldAlert],
  ["/incidents", "Incidents", ScanSearch],
  ["/ai-insights", "AI insights", BrainCircuit],
  ["/sources", "Sources", Network],
  ["/upload", "Ingest logs", FileUp],
  ["/parsers", "Parser studio", Workflow],
  ["/evidence", "Evidence vault", FolderLock],
  ["/reports", "Reports", FileBarChart],
  ["/settings", "Settings", Settings2],
] as const;
export function useLinks() {
  const { user } = useAuth();
  return links.filter(([url]) => user?.role !== "viewer" || url !== "/upload");
}
export function CustomRange({ close }: { close: () => void }) {
  const { scope, setScope } = usePrefs(),
    [error, set] = useState("");
  return (
    <Modal title="Custom range · UTC" close={close}>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          const fields = new FormData(e.currentTarget),
            from = String(fields.get("from")),
            to = String(fields.get("to"));
          if (from >= to) return set("End must be after start.");
          setScope({
            period: "custom",
            start: from + ":00Z",
            end: to + ":00Z",
          });
          close();
        }}
      >
        <label>
          Start
          <input
            data-focus
            type="datetime-local"
            name="from"
            required
            defaultValue={scope.start?.slice(0, 16)}
          />
        </label>
        <label>
          End (exclusive)
          <input
            type="datetime-local"
            name="to"
            required
            defaultValue={scope.end?.slice(0, 16)}
          />
        </label>
        {error && <p role="alert">{error}</p>}
        <button type="submit" className="primary">
          Apply range
        </button>
      </form>
    </Modal>
  );
}
export function Notifications({ close }: { close: () => void }) {
  const q = useData<Alert[]>("incidents/alerts/all?active=true&limit=12", true);
  return (
    <Modal title="Active alerts" close={close}>
      <State query={q}>
        {q.data?.length ? (
          q.data.map((a) => (
            <Link
              key={a.id}
              to={"/threats?id=" + a.id}
              className="list-item"
              onClick={close}
            >
              <strong>{a.title}</strong>
              <div className="muted">{a.rule_name}</div>
            </Link>
          ))
        ) : (
          <Empty>No active alerts</Empty>
        )}
      </State>
    </Modal>
  );
}
export default function Palette({
  close,
  custom,
}: {
  close: () => void;
  custom: () => void;
}) {
  const [value, set] = useState(""),
    query = useDebounce(value.trim()),
    navigate = useNavigate(),
    nav = useLinks();
  const { still, change, contrast, toggle, setScope } = usePrefs();
  const qs = query ? "?limit=6&q=" + encodeURIComponent(query) : null;
  const logs = useData<{ items: Log[] }>(qs ? "logs" + qs : null),
    inc = useData<Incident[]>(qs ? "incidents" + qs : null),
    alerts = useData<Alert[]>(qs ? "incidents/alerts/all" + qs : null);
  const [cursor, select] = useState(0);
  const go = (path: string) => () => navigate(path);
  const items: [string, () => void][] = [
    ...nav.map(([url, name]) => [name, go(url)] as [string, () => void]),
    ["Active alerts", go("/threats?view=active")],
    ["Anomalous events", go("/logs?anomaly=1")],
    ["Export logs", go("/reports")],
    ["Theme · " + (contrast ? "Standard" : "High contrast"), toggle],
  ];
  for (const m of modes) items.push(["Motion · " + m, () => change(m)]);
  for (const key of Object.keys(ranges) as Period[])
    items.push([
      ranges[key],
      key === "custom" ? custom : () => setScope({ period: key }),
    ]);
  const filtered = items.filter(([text]) =>
    text.toLowerCase().includes(value.trim().toLowerCase()),
  );
  if (value.trim() === query) {
    inc.data?.forEach(
      (i) =>
        void filtered.push([
          "Incident · " + i.title,
          go("/incidents?id=" + i.id),
        ]),
    );
    alerts.data?.forEach(
      (i) =>
        void filtered.push(["Alert · " + i.title, go("/threats?id=" + i.id)]),
    );
    logs.data?.items.forEach(
      (l) =>
        void filtered.push([
          "Log · " + l.source_system + " · " + l.message.slice(0, 100),
          go("/logs?id=" + l.id),
        ]),
    );
  }
  function choose(n: number) {
    if (filtered[n]) {
      close();
      filtered[n][1]();
    }
  }
  useEffect(() => {
    document
      .getElementById("pick-" + cursor)
      ?.scrollIntoView({ block: "nearest" });
  }, [cursor]);
  return (
    <Modal title="Command palette" close={close}>
      <input
        data-focus
        aria-label="Search commands and events"
        aria-controls="matches"
        aria-expanded
        role="combobox"
        aria-activedescendant={filtered[cursor] ? "pick-" + cursor : undefined}
        placeholder="Search logs, incidents, alerts or commands…"
        value={value}
        onChange={(e) => {
          set(e.target.value);
          select(0);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") choose(cursor);
          if (filtered.length && ["ArrowDown", "ArrowUp"].includes(e.key)) {
            e.preventDefault();
            select(
              (cursor + (e.key === "ArrowDown" ? 1 : -1) + filtered.length) %
                filtered.length,
            );
          }
        }}
      />
      <motion.div
        className="choices"
        id="matches"
        role="listbox"
        aria-label="Results"
        key={query}
        {...(!still ? fx.pop : {})}
      >
        {filtered.map(([label], i) => (
          <button
            type="button"
            role="option"
            aria-selected={cursor === i}
            tabIndex={-1}
            key={label + String(i)}
            id={"pick-" + i}
            onClick={() => choose(i)}
          >
            <Activity />
            {label}
          </button>
        ))}
      </motion.div>
      {logs.pending ||
      inc.pending ||
      alerts.pending ||
      value.trim() !== query ? (
        <small>Searching…</small>
      ) : (
        !filtered.length && <Empty>No results</Empty>
      )}
      {(logs.error || inc.error || alerts.error) && (
        <p className="error">Some results could not load.</p>
      )}
    </Modal>
  );
}
