import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Incident, EventRow, Alert, post } from "@/services/api";
import { useData, useAction, useDebounce } from "@/hooks/useData";
import { useAuth } from "@/hooks/useAuth";
import { formatUtc, elapsed } from "@/lib/utils";
import {
  Heading,
  Panel,
  State,
  Feedback,
  Tag,
  Empty,
  Export,
} from "@/components/ui/primitives";
export function Timeline({ id }: { id: number }) {
  const [source, set] = useState(""),
    [compare, mark] = useState<number>();
  const q = useData<{ events: EventRow[] }>(
    "incidents/" + id + "/timeline",
    true,
  );
  const events = q.data?.events || [],
    ref = events.find((e) => e.id === compare);
  return (
    <Panel
      title="Event timeline"
      tools={
        <select
          aria-label="Timeline source"
          value={source}
          onChange={(e) => set(e.target.value)}
        >
          <option value="">All sources</option>
          {[...new Set(events.map((v) => v.source_system))].map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      }
    >
      <State query={q}>
        {ref && (
          <button type="button" onClick={() => mark(undefined)}>
            Comparing with #{ref.id} · Clear
          </button>
        )}
        {events
          .filter((e) => !source || source === e.source_system)
          .map((e) => (
            <details key={e.id} className="timeline">
              <summary>
                <time>{formatUtc(e.event_time)}</time>
                {ref?.event_time && e.event_time && (
                  <span className="mint">
                    {" "}
                    · Δ {elapsed(ref.event_time, e.event_time)}
                  </span>
                )}
                <div>
                  {e.source_system} · {e.activity_name}
                </div>
              </summary>
              <div className="stack">
                <p>{e.message}</p>
                <div className="row wrap">
                  <Tag value={e.severity} />
                  Risk {e.risk_score} · ML score {e.anomaly_score}
                </div>
                <p>{e.rules.join(" · ") || "No contributing rule recorded"}</p>
                <div className="row wrap">
                  {e.event_time && (
                    <button type="button" onClick={() => mark(e.id)}>
                      Compare time
                    </button>
                  )}
                  <Link className="link" to={"/logs?id=" + e.id}>
                    Event #{e.id}
                  </Link>
                  {e.evidence_id && (
                    <Link className="link" to={"/evidence?id=" + e.evidence_id}>
                      Evidence #{e.evidence_id}
                    </Link>
                  )}
                </div>
              </div>
            </details>
          ))}
        {!events.length && <Empty>No linked events</Empty>}
      </State>
    </Panel>
  );
}
function Investigation({
  inc,
  refresh,
}: {
  inc: Incident;
  refresh: () => void;
}) {
  const { user, privacyShield } = useAuth(),
    edit = user?.role !== "viewer",
    protectedNote = privacyShield && !!inc.analyst_feedback,
    a = useAction();
  const alerts = useData<Alert[]>(
    "incidents/alerts/all?incident_id=" + inc.id + "&limit=20",
    true,
  );
  const history = useData<{ status: string; at: string }[]>(
    "incidents/" + inc.id + "/history",
  );
  return (
    <div className="stack">
      <Panel title={"INC-" + inc.id} tools={<Export id={inc.id} />}>
        <div className="stack">
          <h2>{inc.title}</h2>
          <div className="row wrap">
            <Tag value={inc.severity} />
            <Tag value={inc.status} />
            Risk {inc.risk_score}/100
          </div>
          <p>{inc.summary}</p>
          <details open>
            <summary>Analytical hypothesis</summary>
            <p>{inc.narrative}</p>
            <ol>
              {inc.recommended_steps.map((v) => (
                <li key={v}>{v}</li>
              ))}
            </ol>
          </details>
          <State query={alerts}>
            <div className="row wrap">
              {alerts.data?.map((v) => (
                <Link className="link" key={v.id} to={"/threats?id=" + v.id}>
                  Alert #{v.id} →
                </Link>
              ))}
            </div>
          </State>
          {edit && (
            <form
              className="stack"
              key={inc.updated_at}
              onSubmit={(e) => {
                e.preventDefault();
                const values = Object.fromEntries(
                  new FormData(e.currentTarget),
                );
                if (
                  protectedNote ||
                  values.analyst_feedback === (inc.analyst_feedback || "")
                ) {
                  delete values.analyst_feedback;
                }
                a.run(async () => {
                  await post(
                    "incidents/" + inc.id,
                    values,
                    "PATCH",
                    privacyShield,
                  );
                  refresh();
                  history.refresh();
                }, "Investigation updated");
              }}
            >
              <label>
                Status
                <select defaultValue={inc.status} name="status">
                  {["open", "investigating", "resolved", "false_positive"].map(
                    (k) => (
                      <option value={k} key={k}>
                        {k.replace("_", " ")}
                      </option>
                    ),
                  )}
                </select>
              </label>
              <label>
                Analyst note
                <textarea
                  name="analyst_feedback"
                  readOnly={protectedNote}
                  rows={2}
                  defaultValue={inc.analyst_feedback || ""}
                />
                {protectedNote && (
                  <small>
                    Turn off Privacy Shield to edit the original note.
                  </small>
                )}
              </label>
              <button type="submit" className="primary" disabled={a.pending}>
                Save investigation
              </button>
              <Feedback action={a} />
            </form>
          )}
          <details>
            <summary>Investigation history</summary>
            <time>{formatUtc(inc.created_at)} · Created</time>
            <State query={history}>
              {history.data?.map((h) => (
                <p key={h.at}>
                  <time>
                    {formatUtc(h.at)} · {h.status}
                  </time>
                </p>
              ))}
            </State>
          </details>
        </div>
      </Panel>
      <Timeline id={inc.id} />
    </div>
  );
}
export default function Incidents() {
  const [p, set] = useSearchParams(),
    [search, type] = useState(""),
    [page, move] = useState(0),
    id = Number(p.get("id"));
  const q = useData<Incident[]>(
    "incidents?limit=25&offset=" +
      page * 25 +
      "&q=" +
      encodeURIComponent(useDebounce(search)),
    true,
  );
  const more = useData<Incident[]>(
    id && !q.data?.some((i) => i.id === id) && q.data
      ? "incidents?id=" + id
      : null,
  );
  const selected = id
    ? q.data?.find((i) => i.id === id) || more.data?.[0]
    : q.data?.[0];
  return (
    <>
      <Heading
        title="Incidents"
        info="Review correlated events, supporting evidence and analyst decisions."
      />
      <div className="split">
        <Panel title="Investigations">
          <input
            type="search"
            aria-label="Filter incidents"
            value={search}
            onChange={(e) => {
              type(e.target.value);
              move(0);
              set({});
            }}
            placeholder="Find an incident…"
          />
          <State query={q}>
            {q.data?.map((i) => (
              <button
                type="button"
                className="list-item"
                aria-current={selected?.id === i.id}
                key={i.id}
                onClick={() => set({ id: String(i.id) })}
              >
                <div className="bar">
                  <Tag value={i.severity} />
                  <small>Risk {i.risk_score}</small>
                </div>
                <p>{i.title}</p>
                <small>
                  INC-{i.id} · {i.status}
                </small>
              </button>
            ))}
            {!q.data?.length && <Empty>No matching investigations</Empty>}
          </State>
          <div className="bar">
            <button
              type="button"
              disabled={!page}
              onClick={() => {
                move(page - 1);
                set({});
              }}
            >
              Previous
            </button>
            <button
              type="button"
              disabled={q.data?.length !== 25}
              onClick={() => {
                move(page + 1);
                set({});
              }}
            >
              Next
            </button>
          </div>
        </Panel>
        {selected ? (
          <Investigation
            key={selected.id}
            inc={selected}
            refresh={() => {
              q.refresh();
              more.refresh();
            }}
          />
        ) : (
          <State query={more}>
            {more.data && <Empty>Incident unavailable</Empty>}
          </State>
        )}
      </div>
    </>
  );
}
