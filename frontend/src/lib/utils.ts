import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
export const cn = (...items: ClassValue[]) => twMerge(clsx(items));
export function formatUtc(value?: string | null) {
  if (!value) return "Unavailable";
  const utc = new Date(/Z$|[+-]\d\d:\d\d$/.test(value) ? value : value + "Z");
  return isNaN(+utc)
    ? "Unavailable"
    : utc.toISOString().slice(0, 19).replace("T", " ") + " UTC";
}
export function failure(e: unknown) {
  return e instanceof Error ? e.message : "Operation failed. Try again.";
}
export const pretty = (s: string) => s.replace(/_/g, " ");
export const number = (v: number) => v.toLocaleString("en-US");
export function elapsed(a: string, b: string) {
  const sec = Math.abs((Date.parse(a) - Date.parse(b)) / 1000);
  return sec < 60
    ? sec + "s"
    : sec < 3600
      ? Math.floor(sec / 60) + "m " + Math.floor(sec % 60) + "s"
      : (sec / 3600).toFixed(1) + "h";
}
export const ranges = {
  latest: "Latest day",
  "15m": "Last 15 minutes",
  "1h": "Last hour",
  "6h": "Last 6 hours",
  "24h": "Last 24 hours",
  "7d": "Last 7 days",
  "30d": "Last 30 days",
  custom: "Custom range",
};
export type Period = keyof typeof ranges;
export type Scope = { period: Period; start?: string; end?: string };
export const params = (scope: Scope) => new URLSearchParams({ ...scope });
