import { useState } from "react";
import { Link } from "react-router-dom";
import { UploadCloud, ArrowRight } from "lucide-react";
import { post, Parser, Result } from "@/services/api";
import { useData, useAction } from "@/hooks/useData";
import {
  Panel,
  Heading,
  State,
  Feedback,
  CopyText,
  Tabs,
} from "@/components/ui/primitives";
import { useAuth } from "@/hooks/useAuth";
const sample =
  "2026-12-08T01:44:10Z auth-srv-02 sshd[8812]: Failed password for example from 192.0.2.1 port 60112 ssh2\n2026-12-08T01:45:05Z fw-edge-01 kernel: DENY OUTBOUND src=192.0.2.1 dst=192.0.2.2 dpt=4444 user=example";
export default function Upload() {
  const { user } = useAuth(),
    parsers = useData<Parser[]>("parsers"),
    action = useAction();
  const [mode, set] = useState("File"),
    [text, write] = useState(""),
    [result, show] = useState<Result>();
  if (user?.role === "viewer")
    return <Heading title="Ingestion requires an analyst or administrator" />;
  return (
    <>
      <Heading
        title="Ingest logs"
        info="Archive a file or parse text from an event stream."
      />
      <div className="cols">
        <Panel
          title="Input"
          tools={
            <Tabs
              items={["File", "Paste"]}
              value={mode}
              change={set}
              label="Input type"
            />
          }
        >
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              if (!f.get("custom_parser_id")) f.delete("custom_parser_id");
              show(undefined);
              action.run(async () => {
                if (mode === "Paste") {
                  f.delete("file");
                  show(
                    await post<Result>("logs/ingest", {
                      ...Object.fromEntries(f),
                      content: text,
                      filename: "manual_stream.log",
                    }),
                  );
                } else show(await post<Result>("logs/upload", f));
              }, "Ingestion complete");
            }}
          >
            <label className="drop" hidden={mode !== "File"}>
              <UploadCloud />
              Choose a log file
              <input
                type="file"
                name="file"
                required={mode === "File"}
                accept=".log,.txt,.csv,.json,.jsonl,.ndjson,.xml,.syslog"
              />
              <small>Up to 10 MiB</small>
            </label>
            {mode === "Paste" && (
              <>
                <label>
                  Log text
                  <textarea
                    rows={7}
                    value={text}
                    onChange={(e) => write(e.target.value)}
                    required
                  />
                </label>
                <button type="button" onClick={() => write(sample)}>
                  Load synthetic example
                </button>
              </>
            )}
            <label>
              Source name (optional)
              <input
                name="source_name"
                placeholder="Use source from log"
                maxLength={128}
              />
            </label>
            <label>
              Log format
              <select name="log_format">
                {["auto", "syslog", "json", "csv", "xml"].map((x) => (
                  <option key={x} value={x}>
                    {x === "auto" ? "Auto-detect" : x.toUpperCase()}
                  </option>
                ))}
              </select>
            </label>
            <State query={parsers}>
              <label>
                Custom parser
                <select name="custom_parser_id">
                  <option value="">Universal parser</option>
                  {parsers.data?.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
            </State>
            <button type="submit" className="primary" disabled={action.pending}>
              Ingest and normalize <ArrowRight />
            </button>
            <Feedback action={action} />
          </form>
        </Panel>
        <Panel title={result ? "Ingestion receipt" : "How ingestion works"}>
          <div className="stack">
            {result ? (
              <>
                <h2>
                  {result.ingested_count}{" "}
                  {result.ingested_count === 1 ? "event" : "events"} ·{" "}
                  {result.detected_format}
                </h2>
                <p>
                  {result.anomalies_detected}{" "}
                  {result.anomalies_detected === 1 ? "anomaly" : "anomalies"} ·{" "}
                  {result.alerts_generated}{" "}
                  {result.alerts_generated === 1 ? "alert" : "alerts"}
                </p>
                <code>
                  SHA-256
                  <br />
                  {result.sha256_hash}
                </code>
                <CopyText value={result.sha256_hash} />
                <Link
                  className="link"
                  to={"/evidence?id=" + result.evidence_id}
                >
                  Review evidence →
                </Link>
              </>
            ) : (
              <>
                <p>
                  Upload the original file to preserve its bytes. Pasted text is
                  archived as UTF-8.
                </p>
                <p className="muted">
                  Syslog, JSON, NDJSON, XML and CSV are supported. A selected
                  parser takes priority over the file format. Only matching
                  lines become events.
                </p>
                <Link className="link" to="/parsers">
                  Test a custom parser →
                </Link>
              </>
            )}
          </div>
        </Panel>
      </div>
    </>
  );
}
