export interface AuthUser {
  id: number;
  privacy_shield_default?: boolean;
  username: string;
  email: string;
  full_name: string;
  role: "admin" | "analyst" | "viewer";
}
const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || ""
).replace(/\/$/, "");

export function apiUrl(path: string) {
  return `${API_BASE_URL}/api/${path.replace(/^\/+/, "")}`;
}
type Auth = { access_token: string; user: AuthUser };
export type Severity = "normal" | "warning" | "high" | "critical";
export interface EventRow {
  id: number;
  event_time: string | null;
  source_system: string;
  source_type: string;
  severity: Severity;
  class_name: string;
  activity_name: string;
  actor_user: string | null;
  src_ip: string | null;
  dst_ip: string | null;
  dst_port: number | null;
  status: string;
  message: string;
  risk_score: number;
  anomaly_score: number;
  is_anomalous: boolean;
  rules: string[];
  evidence_id: number | null;
}
export interface Log extends EventRow {
  class_uid: number;
  ocsf_payload: Record<string, unknown>;
}
export interface Source {
  id: number;
  name: string;
  source_type: string;
  host: string;
  log_format: string;
  total_ingested: number;
  last_seen: string | null;
  status: string;
}
export interface Alert {
  id: number;
  title: string;
  description: string;
  source_system: string;
  rule_name: string;
  severity: Severity;
  acknowledged: boolean;
  false_positive: boolean;
  created_at: string;
  incident_id: number | null;
  log_id: number | null;
}
export interface Incident {
  id: number;
  title: string;
  summary: string;
  severity: Severity;
  status: string;
  created_at: string;
  updated_at: string;
  affected_account: string | null;
  src_ip: string | null;
  source_system: string;
  risk_score: number;
  narrative: string;
  recommended_steps: string[];
  correlated_log_ids: number[];
  analyst_feedback: string | null;
}
export interface Evidence {
  id: number;
  filename: string;
  source_name: string;
  log_format: string;
  byte_size: number;
  sha256_hash: string;
  integrity_status: string;
  record_count: number;
  created_at: string;
  raw_content?: string;
}
export type Verification = {
  evidence_id: number;
  verified: boolean;
  integrity_status: string;
  computed_db_sha256: string;
  computed_vault_file_sha256: string | null;
};
export type Mapping = {
  pattern: string;
  sample_log: string;
  field_mapping: Record<string, string>;
};
export interface Parser extends Mapping {
  id: number;
  name: string;
}
export type Result = {
  evidence_id: number;
  sha256_hash: string;
  detected_format: string;
  ingested_count: number;
  alerts_generated: number;
  anomalies_detected: number;
};
export type Settings = {
  privacy_shield_default: boolean;
  offline_mode: boolean;
  database_engine: string;
  ocsf_version: string;
  ml_engine: string;
};
export type Bucket = {
  time: string;
  at: string;
  incoming: number;
  suspicious: number;
  anomalies: number;
  risk: number | null;
};
export type Overview = {
  metrics: {
    total_logs_processed: number;
    threat_alerts: number;
    open_incidents: number;
    active_systems: number;
    connected_systems: number;
    offline_systems: number;
    parsing_success_rate: number | null;
    attempted: number;
    parsed: number;
    throughput: number;
    anomalies: number;
    undated: number;
    window_total: number;
  };
  start: string;
  end: string;
  activity_series: Bucket[];
  severity_distribution: {
    key: Severity;
    name: string;
    count: number;
    percentage: number;
  }[];
  recent_alerts: Alert[];
  risk_heatmap: {
    system: string;
    avg_risk: number;
    max_risk: number;
    event_count: number;
    status: string;
  }[];
  top_incidents: Pick<Incident, "id" | "title" | "risk_score" | "status">[];
  edges: { a: string; b: string; count: number }[];
};
export const getToken = () => localStorage.getItem("logsentinel_token");
export function setToken(value: string | null) {
  if (value) localStorage.setItem("logsentinel_token", value);
  else localStorage.removeItem("logsentinel_token");
}
export function visibility(shield: boolean) {
  return { headers: { "X-Privacy-Shield": String(shield) } };
}
async function send(path: string, options: RequestInit = {}) {
  const headers = new Headers(options.headers),
    token = getToken();
  if (token) headers.set("Authorization", "Bearer " + token);
  if (options.body && !(options.body instanceof FormData))
    headers.set("Content-Type", "application/json");
  const res = await fetch(apiUrl(path), {
    ...options,
    headers,
    cache: "no-store",
  });
  if (!res.ok) {
    if (
      res.status === 401 &&
      token &&
      getToken() === token &&
      !path.startsWith("auth/login")
    )
      window.dispatchEvent(new Event("session-ended"));
    const body = await res.json().catch(() => null);
    throw new Error(
      res.status >= 500
        ? "The service could not complete this request."
        : typeof body?.detail === "string"
          ? body.detail
          : res.status === 422
            ? "Check the required fields and formats."
            : "Request denied (" + res.status + ")",
    );
  }
  return res;
}
export async function get<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  return (await send(path, options)).json();
}
export function post<T>(
  path: string,
  payload?: unknown,
  method = "POST",
  shield?: boolean,
) {
  return get<T>(path, {
    method,
    ...(shield === undefined ? {} : visibility(shield)),
    body: payload instanceof FormData ? payload : JSON.stringify(payload),
  });
}
export const api = {
  login: (username: string, password: string) =>
    post<Auth>("auth/login", { username, password }),
  register: (payload: {
    username: string;
    password: string;
    email: string;
    full_name: string;
    role: string;
  }) => post<Auth>("auth/register", payload),
  me: () => get<AuthUser>("auth/me"),
  download: async (path: string, name: string, shield: boolean) => {
    const blob = await (await send(path, visibility(shield))).blob();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1500);
  },
};
