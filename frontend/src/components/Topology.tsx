import { useState, useRef, useEffect } from "react";
import { Link } from "react-router-dom";
import { Minus, Plus, RotateCcw } from "lucide-react";
import { Overview } from "@/services/api";
import { Empty } from "./ui/primitives";
import { usePrefs } from "@/hooks/usePreferences";
export default function Topology({ data }: { data: Overview }) {
  const [selection, pick] = useState(""),
    [zoom, scale] = useState(1),
    [offset, pan] = useState([0, 0]),
    [pulse, flash] = useState(false),
    { still } = usePrefs();
  const drag = useRef<number[]>();
  useEffect(() => {
    let t: number;
    function signal() {
      flash(true);
      clearTimeout(t);
      t = window.setTimeout(() => flash(false), 1200);
    }
    window.addEventListener("logsentinel:ingest_update", signal);
    return () => {
      clearTimeout(t);
      window.removeEventListener("logsentinel:ingest_update", signal);
    };
  }, []);
  const nodes = data.risk_heatmap.slice(0, 16).map((s, i, list) => ({
    ...s,
    x: 180 + 118 * Math.sin((i * 6.283) / list.length),
    y: 112 - 83 * Math.cos((i * 6.283) / list.length),
  }));
  const current = nodes.find((node) => node.system === selection) || nodes[0];
  if (!current) return <Empty>No sources reported events in range</Empty>;
  const edges = data.edges
    .map((e) => ({
      ...e,
      from: nodes.find((n) => n.system === e.a),
      to: nodes.find((n) => n.system === e.b),
    }))
    .filter((e) => e.from && e.to);
  const connected = edges.filter((e) => [e.a, e.b].includes(current.system));
  return (
    <>
      <div className="map">
        <svg
          aria-label="Source systems with shared actor or address"
          viewBox="0 0 360 224"
          className={pulse && !still ? "pulse" : ""}
          onPointerDown={(e) => {
            if (e.target instanceof SVGCircleElement) return;
            drag.current = [e.clientX - offset[0], e.clientY - offset[1]];
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            if (drag.current)
              pan(
                [e.clientX - drag.current[0], e.clientY - drag.current[1]].map(
                  (v) => Math.max(-110, Math.min(110, v)),
                ),
              );
          }}
          onPointerUp={() => (drag.current = undefined)}
          onPointerCancel={() => (drag.current = undefined)}
        >
          <g
            transform={
              "translate(" +
              (180 + offset[0]) +
              " " +
              (112 + offset[1]) +
              ") scale(" +
              zoom +
              ") translate(-180 -112)"
            }
          >
            {[1, 0.72, 0.42].map((s) => (
              <ellipse
                key={s}
                cx="180"
                cy="112"
                rx={118 * s}
                ry={83 * s}
                stroke="#63847159"
                strokeDasharray="3 5"
                fill="none"
              />
            ))}
            {edges.map((e) => (
              <path
                key={JSON.stringify([e.a, e.b])}
                d={
                  "M" +
                  e.from!.x +
                  " " +
                  e.from!.y +
                  " Q180 112 " +
                  e.to!.x +
                  " " +
                  e.to!.y
                }
                stroke={connected.includes(e) ? "#00ff94" : "#00d9ff76"}
                fill="none"
                strokeWidth="1.4"
              />
            ))}
            {nodes.map((n, i) => (
              // biome-ignore lint/a11y/useSemanticElements: An SVG group cannot contain a native button. The select provides equivalent navigation.
              <g
                key={n.system}
                role="button"
                tabIndex={0}
                aria-label={i + 1 + " · " + n.system}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    pick(n.system);
                  }
                }}
                onClick={() => pick(n.system)}
                style={{
                  cursor: "pointer",
                  color:
                    n.max_risk >= 85
                      ? "#ff5073"
                      : n.max_risk >= 60
                        ? "#ffb547"
                        : "#00ff94",
                }}
              >
                <title>{n.system}</title>
                <circle
                  cx={n.x}
                  cy={n.y}
                  r="13"
                  fill="currentColor"
                  opacity=".13"
                />
                <circle cx={n.x} cy={n.y} r="5" fill="currentColor" />
                {n === current && (
                  <circle cx={n.x} cy={n.y} r="10" fill="none" stroke="white" />
                )}
                <text
                  x={n.x}
                  y={n.y + 3.5}
                  textAnchor="middle"
                  fontSize="9"
                  fontWeight="bold"
                  style={{ pointerEvents: "none" }}
                >
                  {i + 1}
                </text>
              </g>
            ))}
          </g>
        </svg>
        <div>
          <button
            type="button"
            aria-label="Zoom in"
            onClick={() => scale(Math.min(2.5, zoom + 0.25))}
          >
            <Plus />
          </button>
          <button
            type="button"
            aria-label="Zoom out"
            onClick={() => scale(Math.max(0.6, zoom - 0.25))}
          >
            <Minus />
          </button>
          <button
            type="button"
            aria-label="Reset map"
            onClick={() => {
              scale(1);
              pan([0, 0]);
            }}
          >
            <RotateCcw />
          </button>
        </div>
      </div>
      <div className="bar">
        <select
          aria-label="Select source"
          value={current.system}
          onChange={(e) => pick(e.target.value)}
        >
          {nodes.map((n, i) => (
            <option key={n.system} value={n.system}>
              {i + 1} · {n.system}
            </option>
          ))}
        </select>
        <Link
          className="link"
          to={"/logs?source=" + encodeURIComponent(current.system)}
        >
          {current.event_count} {current.event_count === 1 ? "event" : "events"}
        </Link>
      </div>
      <small>
        Peak risk {current.max_risk} ·{" "}
        {connected.length
          ? "Shared account or IP with " +
            connected
              .map((e) => (e.a === current.system ? e.b : e.a))
              .join(", ")
          : "No shared account or IP in shown sources"}
      </small>
    </>
  );
}
