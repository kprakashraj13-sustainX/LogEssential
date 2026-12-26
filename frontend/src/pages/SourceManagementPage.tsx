import { useState } from "react";
import { Link } from "react-router-dom";
import { Plus, Server, RefreshCw } from "lucide-react";
import { post, Source } from "@/services/api";
import { useData, useAction } from "@/hooks/useData";
import {
  Panel,
  Heading,
  State,
  Feedback,
  Empty,
  Tag,
  Modal,
  Tabs,
} from "@/components/ui/primitives";
import { useAuth } from "@/hooks/useAuth";
import { formatUtc } from "@/lib/utils";
export default function Sources() {
  const edit = useAuth().user?.role !== "viewer",
    q = useData<Source[]>("sources", true),
    action = useAction(),
    add = useAction();
  const [open, set] = useState(false),
    [filter, select] = useState("all");
  const sources = q.data || [],
    stale = (s: Source) =>
      s.status === "active" &&
      (!s.last_seen || Date.now() - Date.parse(s.last_seen) > 300000);
  const shown = sources.filter(
    (s) =>
      filter === "all" ||
      filter === s.status ||
      (filter === "stale" && stale(s)),
  );
  return (
    <>
      <Heading
        title="Sources"
        info="Registration tracks incoming events. Configure forwarding at the source."
      >
        <button type="button" onClick={q.refresh} disabled={q.pending}>
          <RefreshCw />
          Refresh
        </button>
        {edit && (
          <button type="button" className="primary" onClick={() => set(true)}>
            <Plus />
            Register source
          </button>
        )}
      </Heading>
      <State query={q}>
        <Panel
          title={sources.length + " registered systems"}
          tools={
            <Tabs
              label="Source status"
              items={["all", "active", "degraded", "offline", "stale"]}
              value={filter}
              change={select}
            />
          }
        >
          <p className="muted small">
            {sources.filter(stale).length} active sources have no events in the
            last five minutes.
          </p>
          <Feedback action={action} />
          {shown.map((s) => (
            <div key={s.id} className="record">
              <Server />
              <div className="grow">
                <Link
                  className="link"
                  to={"/logs?source=" + encodeURIComponent(s.name)}
                >
                  {s.name}
                </Link>
                <p className="muted small">
                  {s.host} · {s.source_type} · {s.log_format}
                </p>
              </div>
              <div className="grow">
                {s.total_ingested} {s.total_ingested === 1 ? "event" : "events"}
                <div>
                  <time>{formatUtc(s.last_seen)}</time>
                </div>
              </div>
              <Tag value={s.status} />
              {edit && (
                <select
                  aria-label={"Change status for " + s.name}
                  value={s.status}
                  disabled={action.pending}
                  onChange={(e) => {
                    const status = e.target.value;
                    action.run(async () => {
                      await post(
                        "sources/" + s.id + "/status",
                        { status },
                        "PATCH",
                      );
                      q.refresh();
                    }, "Source updated");
                  }}
                >
                  {["active", "offline", "degraded"].map((k) => (
                    <option key={k}>{k}</option>
                  ))}
                </select>
              )}
            </div>
          ))}
          {!shown.length && <Empty>No matching sources</Empty>}
        </Panel>
      </State>
      {open && (
        <Modal title="Register source" close={() => set(false)}>
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              const payload = Object.fromEntries(new FormData(e.currentTarget));
              add.run(async () => {
                await post("sources", payload);
                q.refresh();
                set(false);
              }, "Source registered");
            }}
          >
            <label>
              Source name
              <input required name="name" maxLength={128} />
            </label>
            <label>
              Host or IP
              <input required name="host" maxLength={128} />
            </label>
            <label>
              Type
              <select name="source_type">
                {["server", "firewall", "database", "cloud", "application"].map(
                  (x) => (
                    <option key={x}>{x}</option>
                  ),
                )}
              </select>
            </label>
            <label>
              Format
              <select name="log_format">
                {["syslog", "csv", "json", "xml"].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
            <button type="submit" className="primary" disabled={add.pending}>
              Register source
            </button>
            <Feedback action={add} />
          </form>
        </Modal>
      )}
      {!open && <Feedback action={add} />}
    </>
  );
}
