import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { FileLock2, ShieldCheck } from "lucide-react";
import { Evidence, post, Verification } from "@/services/api";
import { useData, useAction } from "@/hooks/useData";
import {
  Panel,
  Heading,
  State,
  Feedback,
  Empty,
  Tag,
  CopyText,
} from "@/components/ui/primitives";
import { useAuth } from "@/hooks/useAuth";
import { formatUtc } from "@/lib/utils";
export default function Vault() {
  const [params, set] = useSearchParams(),
    id = params.get("id"),
    { privacyShield } = useAuth();
  const [offset, skip] = useState(0),
    q = useData<Evidence[]>("evidence?limit=30&offset=" + offset, true),
    detail = useData<Evidence>(id ? "evidence/" + Number(id) : null);
  const check = useAction(),
    [result, show] = useState<Verification>();
  const ev = detail.data;
  return (
    <>
      <Heading
        title="Evidence vault"
        info="Inspect archived originals and compare both stored copies with the recorded digest."
      />
      <div className="split">
        <Panel title="Evidence records">
          <State query={q}>
            {q.data?.map((e) => (
              <button
                type="button"
                className="list-item"
                aria-current={String(e.id) === id}
                key={e.id}
                onClick={() => set({ id: String(e.id) })}
              >
                <div className="row">
                  <FileLock2 />
                  {e.filename}
                </div>
                <div className="bar sub">
                  <small>
                    EV-{e.id} · {e.record_count}{" "}
                    {e.record_count === 1 ? "event" : "events"}
                  </small>
                  <Tag value={e.integrity_status} />
                </div>
              </button>
            ))}
            {!q.data?.length && <Empty>No records here</Empty>}
          </State>
          <div className="bar">
            <button
              type="button"
              disabled={!offset}
              onClick={() => skip(offset - 30)}
            >
              Previous
            </button>
            <button
              type="button"
              disabled={q.data?.length !== 30}
              onClick={() => skip(offset + 30)}
            >
              Next
            </button>
          </div>
        </Panel>
        <Panel title={ev?.filename || "Evidence details"}>
          {!id ? (
            <Empty>Select a record to inspect its digest.</Empty>
          ) : (
            <State query={detail}>
              {ev && (
                <div className="stack">
                  <div>
                    EV-{ev.id} · {ev.source_name} · {ev.byte_size} bytes
                    <div>
                      <time>{formatUtc(ev.created_at)}</time>
                    </div>
                  </div>
                  <div className="bar">
                    <h3>Recorded SHA-256</h3>
                    <CopyText value={ev.sha256_hash} />
                  </div>
                  <code>{ev.sha256_hash}</code>
                  <button
                    type="button"
                    className="primary"
                    disabled={check.pending}
                    onClick={() =>
                      check.run(async () => {
                        show(
                          await post<Verification>(
                            "evidence/" + ev.id + "/verify",
                          ),
                        );
                        q.refresh();
                        detail.refresh();
                      }, "Check completed")
                    }
                  >
                    <ShieldCheck />
                    Verify both copies
                  </button>
                  <Feedback action={check} />
                  {result?.evidence_id === ev.id && (
                    <>
                      <Tag value={result.integrity_status} />
                      <small>Database digest</small>
                      <code>{result.computed_db_sha256}</code>
                      <small>Vault file digest</small>
                      <code>
                        {result.computed_vault_file_sha256 ||
                          "File unavailable"}
                      </code>
                    </>
                  )}
                  {privacyShield ? (
                    <p className="muted">
                      Privacy shield hides raw content. Disable it in your user
                      controls to inspect the original.
                    </p>
                  ) : (
                    <details>
                      <summary>Raw log text</summary>
                      <pre>{ev.raw_content}</pre>
                    </details>
                  )}
                </div>
              )}
            </State>
          )}
        </Panel>
      </div>
    </>
  );
}
