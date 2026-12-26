import { useState } from "react";
import { motion } from "framer-motion";
import { usePrefs } from "@/hooks/usePreferences";
import { Bucket } from "@/services/api";
import { formatUtc } from "@/lib/utils";
import { Empty, Tabs } from "./ui/primitives";
export function ActivityChart({ rows }: { rows: Bucket[] }) {
  const [focus, set] = useState<number | null>(null),
    [tab, change] = useState("Events"),
    { still } = usePrefs();
  const series = tab === "Events" ? "incoming" : "anomalies";
  const peak = Math.max(1, ...rows.map((v) => v[series]));
  const step = Math.max(1, Math.ceil(peak / 4));
  const width = 720,
    height = 192,
    dx = width / Math.max(1, rows.length);
  function trace(key: "incoming" | "anomalies") {
    const y = (i: number) => height - (rows[i][key] * height) / (step * 4);
    return rows
      .map((_, i) =>
        i
          ? "C " +
            dx * i +
            " " +
            y(i - 1) +
            " " +
            dx * i +
            " " +
            y(i) +
            " " +
            dx * (i + 0.5) +
            " " +
            y(i)
          : "M" + dx * 0.5 + " " + y(0),
      )
      .join(" ");
  }
  const index = focus === null ? -1 : Math.min(rows.length - 1, focus);
  const d = rows[index],
    left = ((index + 0.5) / Math.max(1, rows.length)) * 100;
  return (
    <figure data-picture aria-label="Activity by UTC interval">
      <div className="bar">
        <h2>Event activity</h2>
        <Tabs
          items={["Events", "Anomalies"]}
          value={tab}
          change={change}
          label="Activity series"
        />
      </div>
      <div className="row chart-key">
        <span className="mint">━</span>{" "}
        {tab === "Events" ? "All events" : "Anomalies"}
        {tab === "Events" && (
          <>
            <span className="aqua">━</span>Anomalies
          </>
        )}
      </div>
      {!rows.length ? (
        <Empty>No timestamps in this range</Empty>
      ) : (
        <>
          <div className="plot">
            <div className="ticks">
              {[4, 3, 2, 1, 0].map((n) => (
                <span key={n}>{n * step}</span>
              ))}
            </div>
            <svg
              width="100%"
              height="100%"
              preserveAspectRatio="none"
              viewBox="0 0 720 192"
              aria-hidden="true"
            >
              <defs>
                <linearGradient id="wave" x1="0" y1="0" x2="0" y2="1">
                  <stop stopColor="var(--green)" stopOpacity=".35" />
                  <stop
                    offset="1"
                    stopColor="var(--green)"
                    stopOpacity=".015"
                  />
                </linearGradient>
              </defs>
              {[0, 48, 96, 144, 192].map((n) => (
                <path
                  key={n}
                  stroke="#93bbac32"
                  strokeDasharray="4 5"
                  d={"M0 " + n + "H720"}
                />
              ))}
              <motion.g
                key={tab}
                initial={still ? false : { opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.35 }}
              >
                <path
                  fill="url(#wave)"
                  d={
                    trace(series) +
                    "L" +
                    (720 - dx * 0.5) +
                    " 192H" +
                    dx * 0.5 +
                    "Z"
                  }
                />
                <path
                  stroke="var(--green)"
                  strokeWidth="2.6"
                  vectorEffect="non-scaling-stroke"
                  fill="none"
                  d={trace(series)}
                />
                {tab === "Events" && (
                  <path
                    stroke="var(--cyan)"
                    vectorEffect="non-scaling-stroke"
                    strokeWidth="1.6"
                    fill="none"
                    d={trace("anomalies")}
                  />
                )}
                {rows.map(
                  (r, i) =>
                    r[series] > 0 && (
                      <circle
                        key={r.at}
                        cx={(i + 0.5) * dx}
                        cy={height - (r[series] * height) / (step * 4)}
                        r={3.4}
                        stroke="var(--green)"
                        strokeWidth={1.6}
                        fill="var(--surface)"
                      />
                    ),
                )}
              </motion.g>
            </svg>
            <input
              type="range"
              aria-label="Inspect activity interval"
              min="0"
              max={rows.length - 1}
              value={Math.max(0, index)}
              aria-valuetext={
                d
                  ? d.time +
                    " UTC, " +
                    d.incoming +
                    " events, " +
                    d.anomalies +
                    " anomalies"
                  : "Inspect intervals"
              }
              onFocus={() => set((i) => i ?? 0)}
              onBlur={() => set(null)}
              onPointerLeave={() => set(null)}
              onChange={(e) => set(+e.target.value)}
              onPointerMove={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                set(
                  Math.max(
                    0,
                    Math.floor(
                      ((e.clientX - rect.x) / rect.width) * rows.length,
                    ),
                  ),
                );
              }}
            />
            {d && (
              <div className="cross" style={{ left: left + "%" }}>
                <motion.div
                  className="bubble"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  style={{ transform: "translateX(" + -left + "%)" }}
                >
                  {formatUtc(d.at).slice(5, 16)} UTC
                  <br />
                  {d.incoming} events · {d.anomalies} anomalous
                </motion.div>
              </div>
            )}
          </div>
          <div className="axis">
            {[0, 1, 2, 3, 4, 5, 6].map((n) => (
              <span
                key={n}
                style={{
                  left:
                    ((Math.round(((rows.length - 1) * n) / 6) + 0.5) * 100) /
                      rows.length +
                    "%",
                }}
              >
                {rows[Math.round(((rows.length - 1) * n) / 6)].time}
              </span>
            ))}
          </div>
          <details className="accessible">
            <summary>Interval values</summary>
            <div className="scroll">
              {rows.map((v) => (
                <p key={v.at}>
                  {formatUtc(v.at)} · {v.incoming} events · {v.anomalies}{" "}
                  anomalies
                </p>
              ))}
            </div>
          </details>
        </>
      )}
    </figure>
  );
}
