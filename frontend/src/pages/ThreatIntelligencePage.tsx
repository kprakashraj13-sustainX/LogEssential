import { useSearchParams, Link } from "react-router-dom";
import { Alert, post } from "@/services/api";
import { useData, useAction } from "@/hooks/useData";
import { useAuth } from "@/hooks/useAuth";
import {
  Heading,
  Panel,
  State,
  Empty,
  Tag,
  Tabs,
  Feedback,
} from "@/components/ui/primitives";
import { formatUtc } from "@/lib/utils";
import { useOverview, WindowLabel, Heatmap } from "./OverviewPage";
export default function Threats() {
  const [p, set] = useSearchParams(),
    view = p.get("view") || "all",
    id = p.get("id"),
    offset = Number(p.get("offset") || 0);
  const d = useOverview(),
    edit = useAuth().user?.role !== "viewer",
    a = useAction();
  const q = useData<Alert[]>(
    "incidents/alerts/all?limit=30&offset=" +
      offset +
      "&view=" +
      encodeURIComponent(view) +
      (id ? "&id=" + Number(id) : ""),
    true,
  );
  function update(id: number, changes: object) {
    a.run(async () => {
      await post("incidents/alerts/" + id, changes, "PATCH");
      q.refresh();
      d.refresh();
    }, "Triage updated");
  }
  return (
    <>
      <Heading
        title="Threat radar"
        info="Review alerts across all dates and compare source risk in the selected window."
      >
        <button
          type="button"
          disabled={q.pending}
          onClick={() => {
            q.refresh();
            d.refresh();
          }}
        >
          Refresh
        </button>
      </Heading>
      <div className="split reverse">
        <Panel
          title={id ? "Alert #" + id : "Alert queue"}
          tools={
            id ? (
              <button type="button" onClick={() => set({})}>
                All alerts
              </button>
            ) : (
              <Tabs
                label="Alert status"
                items={["all", "active", "acknowledged", "false_positive"]}
                value={view}
                change={(view) => set({ view })}
              />
            )
          }
        >
          <Feedback action={a} />
          <State query={q}>
            {q.data?.map((v) => (
              <article className="entry" key={v.id}>
                <div className="bar">
                  <Tag value={v.severity} />
                  <time>{formatUtc(v.created_at)}</time>
                </div>
                <h3>{v.title}</h3>
                <p className="muted">{v.description}</p>
                <small>
                  {v.source_system} · {v.rule_name}
                </small>
                <div className="row wrap">
                  {v.incident_id && (
                    <Link
                      className="link"
                      to={"/incidents?id=" + v.incident_id}
                    >
                      Investigate →
                    </Link>
                  )}
                  {v.false_positive ? (
                    <Tag value="false_positive" />
                  ) : v.acknowledged ? (
                    <Tag value="acknowledged" />
                  ) : (
                    edit && (
                      <button
                        type="button"
                        disabled={a.pending}
                        onClick={() => update(v.id, { acknowledged: true })}
                      >
                        Acknowledge
                      </button>
                    )
                  )}
                  {edit && !v.false_positive && (
                    <button
                      type="button"
                      disabled={a.pending}
                      onClick={() => update(v.id, { false_positive: true })}
                    >
                      Mark false positive
                    </button>
                  )}
                </div>
              </article>
            ))}
            {!q.data?.length && <Empty>No matching alerts</Empty>}
          </State>
          {!id && (
            <div className="bar">
              <button
                type="button"
                disabled={!offset}
                onClick={() => set({ view, offset: String(offset - 30) })}
              >
                Previous
              </button>
              <button
                type="button"
                disabled={q.data?.length !== 30}
                onClick={() => set({ view, offset: String(offset + 30) })}
              >
                Next
              </button>
            </div>
          )}
        </Panel>
        <Panel title="Risk by source">
          <State query={d}>
            {d.data && (
              <>
                <small>
                  <WindowLabel data={d.data} />
                </small>
                <Heatmap data={d.data} />
              </>
            )}
          </State>
        </Panel>
      </div>
    </>
  );
}
