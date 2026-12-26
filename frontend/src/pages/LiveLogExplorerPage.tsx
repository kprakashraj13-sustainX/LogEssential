import { useState, useEffect, useRef } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  Pause,
  Play,
  SlidersHorizontal,
  Columns3,
  Download,
  Bookmark,
  RefreshCw,
} from "lucide-react";
import { useData, useDebounce } from "@/hooks/useData";
import { usePrefs } from "@/hooks/usePreferences";
import { useAuth } from "@/hooks/useAuth";
import { Log, Source } from "@/services/api";
import { formatUtc, params } from "@/lib/utils";
import {
  Heading,
  State,
  Modal,
  Json,
  Empty,
  Tag,
  Export,
} from "@/components/ui/primitives";
const options = [
  "Time",
  "Severity",
  "Source",
  "Class",
  "Actor",
  "Risk",
  "Message",
] as const;
type Column = (typeof options)[number];
const widths = {
  Time: 178,
  Severity: 110,
  Source: 158,
  Class: 155,
  Actor: 165,
  Risk: 68,
  Message: 335,
};
function renderCell(l: Log, c: Column) {
  switch (c) {
    case "Time":
      return <time>{formatUtc(l.event_time).replace(" UTC", "")}</time>;
    case "Severity":
      return <Tag value={l.severity} />;
    case "Source":
      return l.source_system;
    case "Class":
      return l.class_name;
    case "Risk":
      return l.risk_score;
    case "Actor":
      return l.actor_user || l.src_ip || "—";
    case "Message":
      return l.message;
  }
}
function LogGrid({
  logs,
  cols,
  open,
}: {
  logs: Log[];
  cols: Column[];
  open: (l: Log) => void;
}) {
  const [top, scroll] = useState(0),
    ref = useRef<HTMLDivElement>(null);
  const row = 48,
    start = Math.max(0, Math.floor(top / row) - 4);
  const style = {
    gridTemplateColumns: cols
      .map((c) => (c === "Message" ? "minmax(320px,1fr)" : widths[c] + "px"))
      .join(" "),
    minWidth: cols.reduce((s, c) => s + widths[c], 0),
  };
  return (
    <div
      className="log-scroll"
      ref={ref}
      onScroll={(e) => scroll(e.currentTarget.scrollTop)}
    >
      <table
        aria-label="Log results"
        aria-rowcount={logs.length + 1}
        style={{ width: "100%", borderSpacing: 0 }}
      >
        <thead className="log-header">
          <tr style={{ ...style, display: "grid" }}>
            {cols.map((c) => (
              <th scope="col" key={c}>
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody
          style={{
            display: "block",
            height: logs.length * row,
            minWidth: style.minWidth,
            position: "relative",
          }}
        >
          {logs.slice(start, start + 23).map((l, i) => (
            <tr
              aria-rowindex={start + i + 2}
              className="log-row"
              key={l.id}
              style={{ ...style, top: (start + i) * row }}
            >
              {cols.map((c, n) => (
                <td key={c}>
                  {n === 0 ? (
                    <button
                      type="button"
                      onClick={() => open(l)}
                      aria-label={"Inspect event " + l.id}
                      onKeyDown={(e) => {
                        if (!["ArrowDown", "ArrowUp"].includes(e.key)) return;
                        e.preventDefault();
                        const idx =
                          start + i + (e.key === "ArrowDown" ? 1 : -1);
                        if (idx < 0 || idx >= logs.length) return;
                        const box = ref.current!;
                        if (
                          idx * row < box.scrollTop ||
                          idx * row > box.scrollTop + box.clientHeight - 100
                        )
                          box.scrollTop = idx * row;
                        requestAnimationFrame(() =>
                          box
                            .querySelector<HTMLButtonElement>(
                              '[aria-rowindex="' + (idx + 2) + '"] button',
                            )
                            ?.focus({ preventScroll: true }),
                        );
                      }}
                    >
                      {renderCell(l, c)}
                    </button>
                  ) : (
                    renderCell(l, c)
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
function choices(
  values: string[],
  selected: string[],
  toggle: (v: string[]) => void,
) {
  return values.map((s) => (
    <label className="check" key={s}>
      <input
        type="checkbox"
        checked={selected.includes(s)}
        onChange={() =>
          toggle(
            selected.includes(s)
              ? selected.filter((v) => v !== s)
              : [...selected, s],
          )
        }
      />
      {s}
    </label>
  ));
}
const size = 200;
export default function Explorer() {
  const [url, setUrl] = useSearchParams(),
    id = url.get("id"),
    { scope } = usePrefs(),
    { user, privacyShield } = useAuth();
  const key = "le-log-options-" + user?.id;
  const [preset, save] = useState(localStorage.getItem(key) || "");
  const [search, type] = useState(""),
    [severities, filter] = useState<string[]>([]),
    [sources, choose] = useState<string[]>([]),
    [anomalous, flag] = useState(false);
  const [columns, configure] = useState<Column[]>(
      options.filter((c) => c !== "Actor"),
    ),
    [dialog, show] = useState(""),
    [selected, open] = useState<Log>();
  const [paused, pause] = useState(false),
    [pending, count] = useState(0),
    [offset, page] = useState(0);
  const debounced = useDebounce(search.trim()),
    all = useData<Source[]>("sources", !paused);
  const undated = url.has("undated");
  useEffect(() => {
    filter(url.getAll("severity"));
    choose(url.getAll("source"));
    flag(url.has("anomaly"));
    page(0);
    open(undefined);
  }, [url]);
  const qs = id
    ? new URLSearchParams({ id })
    : undated
      ? new URLSearchParams({ undated: "true" })
      : params(scope);
  if (!id) {
    severities.forEach((s) => void qs.append("severities", s));
    sources.forEach((s) => void qs.append("sources", s));
    qs.set("anomalous_only", String(anomalous));
    qs.set("q", debounced);
  }
  const signature = qs.toString();
  const [last, track] = useState(signature);
  if (last !== signature) {
    track(signature);
    page(0);
  }
  qs.set("limit", String(size));
  qs.set("offset", String(offset));
  const data = useData<{
    items: Log[];
    total: number;
    start?: string;
    end?: string;
  }>("logs?" + qs, !paused && !offset);
  useEffect(() => {
    function receive(e: Event) {
      if (paused || offset) count((n) => n + (e as CustomEvent).detail.events);
    }
    window.addEventListener("logsentinel:ingest_update", receive);
    return () =>
      window.removeEventListener("logsentinel:ingest_update", receive);
  }, [paused, offset]);
  const result = data.data,
    total = result?.total || 0;
  function reset() {
    setUrl({});
    choose([]);
    filter([]);
    flag(false);
    type("");
    page(0);
  }
  function resume() {
    pause(false);
    page(0);
    count(0);
    data.refresh();
  }
  const log = id
    ? result?.items[0]
    : selected && result?.items.find((r) => r.id === selected.id);
  return (
    <>
      <Heading
        title="Log explorer"
        info={
          id
            ? "Direct event lookup"
            : undated
              ? "Events without a reliable timestamp"
              : result?.start
                ? formatUtc(result.start).slice(0, 16) +
                  " – " +
                  formatUtc(result.end).slice(0, 16) +
                  " UTC"
                : "Timestamps in UTC"
        }
      >
        {!!pending && (
          <button type="button" className="mint" onClick={resume}>
            {pending} new · Latest
          </button>
        )}
        {!id && (
          <button
            type="button"
            onClick={() => (paused ? resume() : pause(true))}
          >
            {paused ? (
              <>
                <Play />
                Resume
              </>
            ) : (
              <>
                <Pause />
                Pause live
              </>
            )}
          </button>
        )}
        <button type="button" onClick={() => show("export")}>
          <Download />
          Export
        </button>
      </Heading>
      <div className="panel console">
        {id ? (
          <button type="button" onClick={reset}>
            All events
          </button>
        ) : (
          <div className="row wrap tools">
            <input
              type="search"
              value={search}
              onChange={(e) => type(e.target.value)}
              placeholder="Search user, IP, system or message…"
              aria-label="Search logs"
            />
            <button type="button" onClick={() => show("filters")}>
              <SlidersHorizontal />
              Filters ({sources.length + severities.length + Number(anomalous)})
            </button>
            <button type="button" onClick={() => show("columns")}>
              <Columns3 />
              Columns
            </button>
            {preset && (
              <button
                type="button"
                onClick={() => {
                  const p = JSON.parse(preset);
                  filter(p.severities);
                  flag(p.anomalous);
                  configure(p.columns);
                }}
              >
                <Bookmark />
                Apply saved
              </button>
            )}
            <button
              type="button"
              aria-label="Refresh events"
              disabled={data.pending}
              onClick={data.refresh}
            >
              <RefreshCw />
            </button>
            <button type="button" onClick={reset}>
              Reset
            </button>
          </div>
        )}
        <State query={data}>
          {result?.items.length ? (
            <LogGrid
              key={signature + ":" + offset}
              logs={result.items}
              cols={columns}
              open={open}
            />
          ) : (
            <Empty>
              No matching events. Try another time range or reset filters.
            </Empty>
          )}
        </State>
        <div className="bar log-footer">
          <span>
            {total ? offset + 1 : 0}–{Math.min(total, offset + size)} of {total}{" "}
            · {privacyShield ? "Masked" : "Shield off"}
          </span>
          <div className="row">
            <button
              type="button"
              disabled={!offset}
              onClick={() => page(offset - size)}
            >
              Previous
            </button>
            <button
              type="button"
              disabled={offset + size >= total}
              onClick={() => page(offset + size)}
            >
              Next
            </button>
          </div>
        </div>
      </div>
      {dialog === "export" && (
        <Modal title="Export events" close={() => show("")}>
          <p>
            Download the latest 250 events across all sources and dates.
            Explorer filters do not apply.
          </p>
          <Export />
        </Modal>
      )}
      {(dialog === "columns" || dialog === "filters") && (
        <Modal
          title={dialog === "filters" ? "Filter events" : "Visible columns"}
          close={() => show("")}
        >
          <div className="stack">
            {dialog === "filters" ? (
              <>
                <h3>Severity</h3>
                <div className="row wrap">
                  {choices(
                    ["critical", "high", "warning", "normal"],
                    severities,
                    filter,
                  )}
                </div>
                <label className="check">
                  <input
                    type="checkbox"
                    checked={anomalous}
                    onChange={(e) => flag(e.target.checked)}
                  />
                  Anomalous only
                </label>
                <h3>Sources</h3>
                <State query={all}>
                  <div className="scroll">
                    {choices(
                      all.data?.map((s) => s.name) || [],
                      sources,
                      choose,
                    )}
                  </div>
                </State>
                <small>
                  Use the time selector in the toolbar for custom UTC
                  timestamps.
                </small>
              </>
            ) : (
              choices([...options], columns, (v) => {
                if (v.length) configure(options.filter((x) => v.includes(x)));
              })
            )}
            <small>
              Save severity, anomaly and column preferences locally. Search
              terms and source names stay out of storage.
            </small>
            <div className="row">
              <button
                type="button"
                onClick={() => {
                  const value = JSON.stringify({
                    severities,
                    anomalous,
                    columns,
                  });
                  localStorage.setItem(key, value);
                  save(value);
                  show("");
                }}
              >
                Save preferences
              </button>
              <button
                type="button"
                className="primary"
                onClick={() => show("")}
              >
                Done
              </button>
            </div>
          </div>
        </Modal>
      )}
      {log && (
        <Modal
          title={"Event #" + log.id}
          close={() => (id ? reset() : open(undefined))}
        >
          <div className="stack">
            <div className="bar">
              <Tag value={log.severity} />
              <time>{formatUtc(log.event_time)}</time>
            </div>
            <h3>
              {log.source_system} · {log.class_name}
            </h3>
            <p>{log.message}</p>
            <div>
              Risk {log.risk_score}/100 · ML score {log.anomaly_score}
            </div>
            <p>{log.rules.join(" · ") || "No rules recorded"}</p>
            {log.evidence_id && (
              <Link className="link" to={"/evidence?id=" + log.evidence_id}>
                Inspect evidence #{log.evidence_id} →
              </Link>
            )}
            <Json data={log.ocsf_payload} />
          </div>
        </Modal>
      )}
    </>
  );
}
