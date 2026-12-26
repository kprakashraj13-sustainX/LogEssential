import { useState } from "react";
import { Link } from "react-router-dom";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { usePrefs } from "@/hooks/usePreferences";
import { Incident } from "@/services/api";
import { useData } from "@/hooks/useData";
import { Heading, Panel, State, Empty, Tag } from "@/components/ui/primitives";
import { Timeline } from "./IncidentCenterPage";
import { useOverview, WindowLabel } from "./OverviewPage";
export default function Insights() {
  const q = useOverview(),
    { still } = usePrefs(),
    [id, select] = useState(0),
    [offset, skip] = useState(0);
  const incidents = useData<Incident[]>(
      "incidents?limit=12&offset=" + offset,
      true,
    ),
    data = q.data;
  return (
    <>
      <Heading title="AI insights" info={<WindowLabel data={data} />} />
      <State query={q}>
        {data && (
          <div className="cols">
            <Panel title="Peak risk over time" tools={<small>0–100</small>}>
              {data.metrics.window_total > 0 ? (
                <div style={{ height: 210 }}>
                  <ResponsiveContainer>
                    <BarChart data={data.activity_series}>
                      <XAxis
                        dataKey="time"
                        tick={{ fill: "var(--muted)", fontSize: 11 }}
                      />
                      <YAxis
                        width={32}
                        domain={[0, 100]}
                        tick={{ fill: "var(--muted)", fontSize: 11 }}
                      />
                      <Tooltip
                        contentStyle={{ background: "#0d1714", border: "none" }}
                        cursor={{ fill: "#ffffff11" }}
                      />
                      <Bar
                        name="Peak risk"
                        dataKey="risk"
                        fill="#00d9ff"
                        isAnimationActive={!still}
                        animationDuration={300}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <Empty>No activity in this range</Empty>
              )}
              <details>
                <summary>Read values</summary>
                {data.activity_series.map((v) => (
                  <p key={v.at}>
                    {v.time} · {v.risk ?? "No events"}
                  </p>
                ))}
              </details>
            </Panel>
            <Panel title="What drives risk?">
              <div className="stack">
                <h3>{data.metrics.anomalies} flagged events</h3>
                <p className="muted">
                  Isolation Forest estimates unusual behavior against a
                  synthetic baseline. Rules weigh failures, ports and sensitive
                  operations. A score of 60 or more also flags an event.
                </p>
                <p>
                  An anomaly suggests a lead. Confirm it against event and
                  evidence records.
                </p>
                <Link className="link" to="/logs?anomaly=1">
                  Inspect flagged events →
                </Link>
              </div>
            </Panel>
          </div>
        )}
      </State>
      <Panel title="Correlated hypotheses · All dates">
        <State query={incidents}>
          {incidents.data?.map((i) => (
            <article key={i.id} className="entry">
              <div className="bar">
                <h3>{i.title}</h3>
                <Tag value={i.severity} />
              </div>
              <p>{i.narrative}</p>
              <details>
                <summary>Recommended checks</summary>
                <ol>
                  {i.recommended_steps.map((s) => (
                    <li key={s}>{s}</li>
                  ))}
                </ol>
              </details>
              <div className="row wrap">
                <button
                  type="button"
                  onClick={() => select(id === i.id ? 0 : i.id)}
                >
                  {id === i.id
                    ? "Hide timeline"
                    : "Explain risk " + i.risk_score}
                </button>
                <Link className="link" to={"/incidents?id=" + i.id}>
                  Investigate →
                </Link>
              </div>
              {id === i.id && <Timeline id={i.id} />}
            </article>
          ))}
          {!incidents.data?.length && <Empty>No hypotheses available</Empty>}
        </State>
        <div className="bar">
          <button
            type="button"
            disabled={!offset}
            onClick={() => skip(offset - 12)}
          >
            Previous
          </button>
          <button
            type="button"
            disabled={incidents.data?.length !== 12}
            onClick={() => skip(offset + 12)}
          >
            Next
          </button>
        </div>
      </Panel>
    </>
  );
}
