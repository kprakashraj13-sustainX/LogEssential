import { useEffect, useState } from "react";
import { getToken } from "./api";
const WS_BASE_URL = (
  import.meta.env.VITE_WS_BASE_URL || ""
).replace(/\/$/, "");
export function useLive() {
  const [status, change] = useState("Connecting");
  useEffect(() => {
    let closed = false,
      attempt = 0,
      ws: WebSocket | undefined,
      retry: number,
      batch: number,
      heart: number,
      watch: number;
    const seen = new Set<number>();
    let pending = 0,
      alerts = 0,
      events = 0;
    function connect() {
      if (closed || !getToken()) return;
      const socketUrl = WS_BASE_URL
        ? `${WS_BASE_URL}/ws/alerts`
        : `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws/alerts`;
      ws = new WebSocket(socketUrl);
      watch = window.setTimeout(() => ws?.close(), 10000);
      ws.onopen = () => {
        if (!closed) ws?.send(JSON.stringify({ token: getToken() }));
      };
      ws.onmessage = (e) => {
        if (closed) return;
        let msg: {
          type: string;
          evidence_id: number;
          alerts_generated: number;
          ingested_count: number;
        };
        try {
          msg = JSON.parse(e.data);
        } catch {
          return;
        }
        if (msg.type === "connected") {
          clearTimeout(watch);
          attempt = 0;
          change("Connected");
          heart = window.setInterval(() => {
            if (ws?.readyState === 1) ws.send("ping");
          }, 25000);
          return;
        }
        if (
          msg.type !== "ingest_update" ||
          !Number.isInteger(msg.evidence_id) ||
          seen.has(msg.evidence_id)
        )
          return;
        seen.add(msg.evidence_id);
        if (seen.size > 256) seen.delete(seen.values().next().value!);
        alerts += msg.alerts_generated;
        events += msg.ingested_count;
        if (!pending++)
          batch = window.setTimeout(() => {
            window.dispatchEvent(
              new CustomEvent("logsentinel:ingest_update", {
                detail: { events, alerts },
              }),
            );
            pending = events = alerts = 0;
          }, 600);
      };
      ws.onclose = (e) => {
        clearTimeout(watch);
        clearInterval(heart);
        if (closed) return;
        change("Disconnected");
        if (e.code === 4401) {
          window.dispatchEvent(new Event("session-ended"));
          return;
        }
        retry = window.setTimeout(
          connect,
          Math.min(30000, 1000 * 2 ** attempt++) + Math.random() * 350,
        );
      };
    }
    const init = setTimeout(connect, 10);
    return () => {
      closed = true;
      clearTimeout(init);
      clearTimeout(batch);
      clearTimeout(watch);
      clearInterval(heart);
      clearTimeout(retry);
      ws?.close();
    };
  }, []);
  return status;
}
