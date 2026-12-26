import { useState } from "react";
import { Link } from "react-router-dom";
import { Dna, Play } from "lucide-react";
import { post, Parser } from "@/services/api";
import { useData, useAction } from "@/hooks/useData";
import {
  Panel,
  Heading,
  State,
  Feedback,
  Empty,
  Json,
} from "@/components/ui/primitives";
import { useAuth } from "@/hooks/useAuth";
type DNA = {
  suggested_regex: string;
  suggested_mapping: Record<string, string>;
  detected_tokens: string[];
  top_signatures: { pattern: string; count: number }[];
};
export default function Studio() {
  const { user, privacyShield } = useAuth(),
    edit = user?.role !== "viewer",
    q = useData<Parser[]>("parsers"),
    a = useAction();
  const [sample, change] = useState(
      "2026-12-08T03:15:22Z vpn-gw-01 AUTH_FAIL src=192.0.2.12 dst=192.0.2.19 dpt=443 user=sample",
    ),
    [name, title] = useState(""),
    [pattern, regex] = useState(
      "(?P<timestamp>\\S+)\\s+(?P<source_system>\\S+)\\s+(?P<message>.+)",
    ),
    [mapping, map] = useState("{}"),
    [dna, inspect] = useState<DNA>(),
    [preview, show] = useState<{ matched_count: number; preview: unknown[] }>();
  function payload() {
    let fields: Record<string, string>;
    try {
      fields = JSON.parse(mapping);
    } catch {
      throw Error("Enter valid JSON for the field mapping.");
    }
    return { pattern, sample_log: sample, field_mapping: fields };
  }
  return (
    <>
      <Heading
        title="Parser studio"
        info="Test a named expression against sample text before ingestion."
      />
      <div className="cols">
        <Panel title="Extraction rules">
          <div className="stack">
            <label>
              Sample log
              <textarea
                rows={4}
                value={sample}
                onChange={(e) => {
                  change(e.target.value);
                  show(undefined);
                  inspect(undefined);
                }}
              />
            </label>
            <button
              type="button"
              disabled={a.pending || !sample.trim()}
              onClick={() =>
                a.run(async () => {
                  const d = await post<DNA>("parsers/dna", {
                    sample_log: sample,
                  });
                  inspect(d);
                  regex(d.suggested_regex);
                  map(JSON.stringify(d.suggested_mapping));
                  show(undefined);
                }, "Pattern suggested")
              }
            >
              <Dna />
              Analyze log DNA
            </button>
            {dna && (
              <div className="muted">
                {dna.detected_tokens.join(" · ")}
                <pre>{dna.top_signatures.map((v) => v.pattern).join("\n")}</pre>
              </div>
            )}
            <label>
              Named regular expression
              <textarea
                rows={5}
                value={pattern}
                onChange={(e) => {
                  regex(e.target.value);
                  show(undefined);
                }}
              />
            </label>
            <label>
              Field mapping · JSON
              <textarea
                rows={3}
                value={mapping}
                onChange={(e) => {
                  map(e.target.value);
                  show(undefined);
                }}
              />
            </label>
            <button
              type="button"
              className="primary"
              disabled={a.pending || !pattern || !sample}
              onClick={() =>
                a.run(
                  async () => show(await post("parsers/test", payload())),
                  "Test complete",
                )
              }
            >
              <Play />
              Test extraction
            </button>
            {edit && (
              <>
                <label>
                  Parser name
                  <input
                    maxLength={128}
                    value={name}
                    onChange={(e) => title(e.target.value)}
                  />
                </label>
                <button
                  type="button"
                  disabled={a.pending || !name.trim() || !pattern}
                  onClick={() =>
                    a.run(async () => {
                      await post("parsers", {
                        ...payload(),
                        name: name.trim(),
                      });
                      q.refresh();
                    }, "Saved for ingestion")
                  }
                >
                  Save parser
                </button>
              </>
            )}
            <Feedback action={a} />
          </div>
        </Panel>
        <div className="stack">
          <Panel title="OCSF preview">
            {preview ? (
              <>
                <p>
                  {preview.matched_count}{" "}
                  {preview.matched_count === 1 ? "match" : "matches"}
                </p>
                <Json data={preview.preview} />
              </>
            ) : (
              <Empty>Test the pattern to inspect extracted fields.</Empty>
            )}
          </Panel>
          <Panel
            title="Saved parsers"
            tools={
              edit ? (
                <Link className="link" to="/upload">
                  Ingest logs →
                </Link>
              ) : null
            }
          >
            {privacyShield && (
              <small>
                Saved samples are hidden by Privacy Shield. Supply your own
                sample to test a copy.
              </small>
            )}
            <State query={q}>
              {q.data?.length ? (
                q.data.map((p) => (
                  <button
                    type="button"
                    key={p.id}
                    className="list-item"
                    onClick={() => {
                      title(p.name + " copy");
                      regex(p.pattern);
                      map(JSON.stringify(p.field_mapping));
                      change(p.sample_log);
                      show(undefined);
                      inspect(undefined);
                    }}
                  >
                    {p.name}
                    <div className="small muted">Load a copy</div>
                  </button>
                ))
              ) : (
                <Empty>No saved parsers</Empty>
              )}
            </State>
          </Panel>
        </div>
      </div>
    </>
  );
}
