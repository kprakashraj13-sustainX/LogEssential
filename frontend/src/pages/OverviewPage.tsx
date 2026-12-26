import { useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowUpRight,
  Database,
  Network,
  RefreshCw,
  ShieldAlert,
  ScanSearch,
  Activity,
} from "lucide-react";
import {
  Heading,
  Panel,
  Count,
  Empty,
  State,
  Tag,
  Export,
} from "@/components/ui/primitives";
import { ActivityChart } from "@/components/ActivityChart";
import Topology from "@/components/Topology";
import { usePrefs } from "@/hooks/usePreferences";
import { useData } from "@/hooks/useData";
import { formatUtc, params, number } from "@/lib/utils";
import { Overview } from "@/services/api";
export function useOverview() {
  const { scope } = usePrefs();
  return useData<Overview>("analytics/overview?" + params(scope), true);
}
export function WindowLabel({ data }: { data?: Overview }) {
  return data ? (
    <>
      {formatUtc(data.start).slice(0, 16)} – {formatUtc(data.end).slice(0, 16)}{" "}
      UTC
    </>
  ) : (
    <>Event time in UTC</>
  );
}
export default function OverviewPage() {
  const query = useOverview(),
    d = query.data,
    m = d?.metrics;
  const [highlight, pick] = useState<string | null>(null);
  const stats = m
    ? [
        {
          label: "Processed logs",
          n: m.total_logs_processed,
          icon: Database,
          url: "/logs",
          note: number(m.window_total) + " in range",
        },
        {
          label: "Active alerts",
          n: m.threat_alerts,
          icon: ShieldAlert,
          url: "/threats?view=active",
          note: "Awaiting review",
        },
        {
          label: "Connected systems",
          n: m.active_systems,
          icon: Network,
          url: "/sources",
          note: "Of " + m.connected_systems + " registered",
        },
        {
          label: "Open incidents",
          n: m.open_incidents,
          icon: ScanSearch,
          url: "/incidents",
          note: "Open or investigating",
        },
      ]
    : [];
  const seg = d?.severity_distribution.slice().reverse() || [],
    chosen = seg.find((s) => s.key === highlight);
  return (
    <>
      <Heading
        title="Security overview"
        info={
          <>
            <WindowLabel data={d} />
            {query.updated && (
              <> · Updated {formatUtc(query.updated).slice(11, 19)}</>
            )}
          </>
        }
      >
        {d?.recent_alerts[0]?.incident_id && (
          <Export id={d.recent_alerts[0].incident_id} />
        )}
        <button
          type="button"
          onClick={query.refresh}
          disabled={query.pending}
          title={"Updated " + formatUtc(query.updated)}
        >
          <RefreshCw className={query.pending ? "spin" : ""} />
          Refresh
        </button>
      </Heading>
      <State query={query}>
        {d && m && (
          <>
            <section
              className="metrics"
              aria-label="Lifetime and current totals"
            >
              {stats.map(({ label, n, icon: Icon, url, note }) => (
                <Link to={url} key={label}>
                  <div className="row">
                    <Icon />
                    {label}
                  </div>
                  <strong>
                    <Count value={n} />
                  </strong>
                  <small>{note}</small>
                </Link>
              ))}
            </section>
            <div className="analytics-grid">
              <Panel className="activity">
                <ActivityChart rows={d.activity_series} />
                <div className="chart-foot">
                  <span>
                    <Activity />{" "}
                    {m.throughput.toLocaleString(undefined, {
                      maximumSignificantDigits: 3,
                    })}{" "}
                    events/min
                  </span>
                  <span
                    title={
                      m.attempted
                        ? m.parsed +
                          " of " +
                          m.attempted +
                          " records matched, by ingestion time"
                        : "No measured parser outcomes in range"
                    }
                  >
                    Parsing success{" "}
                    <strong>
                      {m.parsing_success_rate == null
                        ? "Unavailable"
                        : m.parsing_success_rate + "%"}
                    </strong>
                  </span>
                </div>
              </Panel>
              <Panel
                title="Severity distribution"
                tools={
                  <Link className="link" aria-label="Explore logs" to="/logs">
                    <ArrowUpRight />
                  </Link>
                }
              >
                <div className="donut">
                  <svg viewBox="0 0 116 116" aria-hidden="true">
                    <circle
                      cx="58"
                      cy="58"
                      r="49"
                      fill="none"
                      stroke="#15251e"
                      strokeWidth="12"
                    />
                    {seg.map((s, i) => {
                      const percent = (100 * s.count) / (m.window_total || 1),
                        before =
                          (seg.slice(0, i).reduce((n, x) => n + x.count, 0) *
                            100) /
                          (m.window_total || 1);
                      return (
                        <circle
                          key={s.key}
                          className={s.key}
                          cx="58"
                          cy="58"
                          r="49"
                          fill="none"
                          pathLength="100"
                          stroke="var(--tone)"
                          opacity={!chosen || chosen === s ? 1 : 0.32}
                          strokeWidth={chosen === s ? 15 : 12}
                          strokeDasharray={
                            Math.max(0, percent - Math.min(1, percent / 5)) +
                            " 100"
                          }
                          strokeDashoffset={-before}
                          transform="rotate(-90 58 58)"
                        />
                      );
                    })}
                  </svg>
                  <div>
                    <strong>{number(chosen?.count ?? m.window_total)}</strong>
                    <small>{chosen?.name || "Events"}</small>
                  </div>
                </div>
                <div className="severity-list">
                  {seg.map((s) => (
                    <Link
                      key={s.key}
                      to={"/logs?severity=" + s.key}
                      onFocus={() => pick(s.key)}
                      onBlur={() => pick(null)}
                      onMouseEnter={() => pick(s.key)}
                      onMouseLeave={() => pick(null)}
                    >
                      <Tag value={s.key} />
                      <strong>{number(s.count)}</strong>
                      <span>{s.percentage}%</span>
                    </Link>
                  ))}
                </div>
              </Panel>
              <Panel
                title="Recent alerts"
                tools={
                  <Link className="link" to="/threats">
                    View all <ArrowUpRight />
                  </Link>
                }
              >
                {d.recent_alerts.map((a) => (
                  <Link
                    className="alert-line"
                    to={"/threats?id=" + a.id}
                    key={a.id}
                  >
                    <Tag value={a.severity} />
                    <div>
                      <strong>{a.title}</strong>
                      <small>
                        {a.source_system} · {a.rule_name}
                      </small>
                    </div>
                    <time title={formatUtc(a.created_at)}>
                      {formatUtc(a.created_at).slice(11, 16)}
                    </time>
                  </Link>
                ))}
                {!d.recent_alerts.length && (
                  <Empty>No alerts in this range</Empty>
                )}
              </Panel>
              <Panel
                title="Source topology"
                tools={
                  <Link className="link" to="/sources">
                    Sources <ArrowUpRight />
                  </Link>
                }
              >
                <Topology data={d} />
              </Panel>
              <Panel title="Source risk" tools={<small>Peak risk / 100</small>}>
                <Heatmap data={d} />
              </Panel>
              <Panel
                title="Investigations"
                tools={<small>Current queue</small>}
              >
                {d.top_incidents.map((i) => (
                  <Link
                    className="list-item"
                    key={i.id}
                    to={"/incidents?id=" + i.id}
                  >
                    <Tag value={i.status} /> · Risk {i.risk_score}
                    <div>{i.title}</div>
                  </Link>
                ))}
                {!d.top_incidents.length && (
                  <Empty>No open investigations</Empty>
                )}
              </Panel>
            </div>
            {m.undated > 0 && (
              <Link className="link" to="/logs?undated=1">
                {m.undated} undated events excluded from time charts
              </Link>
            )}
          </>
        )}
      </State>
    </>
  );
}
export function Heatmap({ data }: { data: Overview }) {
  return (
    <div className="scroll">
      {data.risk_heatmap.map((s) => (
        <Link
          key={s.system}
          className="risk-line"
          to={"/logs?source=" + encodeURIComponent(s.system)}
        >
          <div>
            <strong>{s.system}</strong>
            <small>
              {s.event_count} {s.event_count === 1 ? "event" : "events"} ·{" "}
              {s.status}
            </small>
          </div>
          <meter
            aria-label={s.system + " maximum risk"}
            min={0}
            max={100}
            value={s.max_risk}
          />
          <span className="mono">{s.max_risk}</span>
        </Link>
      ))}
      {!data.risk_heatmap.length && <Empty>No source activity in range</Empty>}
    </div>
  );
}
