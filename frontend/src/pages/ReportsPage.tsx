import { useState } from "react";
import { FileText } from "lucide-react";
import { useData, useDebounce } from "@/hooks/useData";
import { Incident } from "@/services/api";
import {
  Heading,
  Panel,
  Export,
  State,
  Empty,
  Tag,
} from "@/components/ui/primitives";
import { useAuth } from "@/hooks/useAuth";
export default function Reports() {
  const [query, set] = useState(""),
    [offset, skip] = useState(0),
    { privacyShield } = useAuth();
  const q = useData<Incident[]>(
    "incidents?limit=25&offset=" +
      offset +
      "&q=" +
      encodeURIComponent(useDebounce(query)),
  );
  return (
    <>
      <Heading
        title="Reports"
        info={
          privacyShield
            ? "Privacy shield is on. Downloads use masked fields."
            : "Privacy shield is off. Downloads may include personal data."
        }
      />
      <Panel title="SIEM export" tools={<Export />}>
        <p className="muted">
          Latest 250 events across all sources. Choose structured JSON Lines or
          ArcSight CEF.
        </p>
      </Panel>
      <Panel
        title="Incident reports"
        tools={
          <input
            aria-label="Find incident"
            type="search"
            placeholder="Find incident"
            value={query}
            onChange={(e) => {
              skip(0);
              set(e.target.value);
            }}
          />
        }
      >
        <State query={q}>
          {q.data?.map((i) => (
            <div className="record" key={i.id}>
              <FileText />
              <div className="grow">
                <strong>{i.title}</strong>
                <div>
                  <small>
                    INC-{i.id} · Risk {i.risk_score}
                  </small>
                </div>
              </div>
              <Tag value={i.severity} />
              <Export id={i.id} />
            </div>
          ))}
          {!q.data?.length && <Empty>No incidents found</Empty>}
        </State>
        <div className="bar">
          <button
            type="button"
            disabled={!offset}
            onClick={() => skip(offset - 25)}
          >
            Previous
          </button>
          <button
            type="button"
            disabled={q.data?.length !== 25}
            onClick={() => skip(offset + 25)}
          >
            Next
          </button>
        </div>
      </Panel>
    </>
  );
}
