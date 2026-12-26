import { ReactNode, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, animate } from "framer-motion";
import {
  AlertCircle,
  Check,
  Copy,
  Download,
  LoaderCircle,
  X,
} from "lucide-react";
import { usePrefs } from "@/hooks/usePreferences";
import { useAction } from "@/hooks/useData";
import { api } from "@/services/api";
import { useAuth } from "@/hooks/useAuth";
import { pretty, number } from "@/lib/utils";
export const fx = {
  page: {
    initial: { opacity: 0, y: 7 },
    animate: { opacity: 1, y: 0 },
    exit: { opacity: 0 },
    transition: { duration: 0.26 },
  },
  pop: {
    initial: { opacity: 0, y: -5, scale: 0.985 },
    animate: { opacity: 1, y: 0, scale: 1 },
    exit: { opacity: 0, y: -3 },
    transition: { duration: 0.18 },
  },
  reveal: {
    initial: { opacity: 0, y: 9 },
    whileInView: { opacity: 1, y: 0 },
    viewport: { once: true },
    transition: { duration: 0.32 },
  },
  spring: { type: "spring" as const, damping: 27, stiffness: 340 },
  tap: { whileTap: { scale: 0.98 }, transition: { duration: 0.12 } },
};
export function Brand({ small = false }: { small?: boolean }) {
  const { still } = usePrefs();
  return (
    <span className="brand">
      <svg
        width="34"
        height="34"
        viewBox="0 0 36 36"
        aria-hidden="true"
        fill="currentColor"
      >
        {[
          "M3 8 18 0 33 8 26 12 18 8 10 12 10 22 3 18Z",
          "M13 14 18 11 32 18 25 22 13 16Z",
          "M3 22 18 30 33 22 33 29 18 36 3 28Z",
        ].map((d, i) => (
          <motion.path
            key={d}
            d={d}
            initial={still ? false : { opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{
              delay: still ? 0 : i * 0.07,
              duration: still ? 0 : 0.4,
            }}
          />
        ))}
      </svg>
      {!small && (
        <span>
          Log<span>Essential</span>
        </span>
      )}
    </span>
  );
}
export function Heading({
  title,
  info,
  children,
}: {
  title: string;
  info?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="heading">
      <div>
        <h1>{title}</h1>
        {info && <div className="muted sub">{info}</div>}
      </div>
      <div className="row wrap">{children}</div>
    </div>
  );
}
export function Panel({
  title,
  tools,
  children,
  className = "",
}: {
  title?: ReactNode;
  tools?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const { still } = usePrefs();
  return (
    <motion.section
      {...(!still ? fx.reveal : {})}
      className={"panel " + className}
    >
      {(title || tools) && (
        <div className="bar">
          <h2>{title}</h2>
          {tools}
        </div>
      )}
      {children}
    </motion.section>
  );
}
export function Count({ value }: { value: number }) {
  const ref = useRef<HTMLSpanElement>(null),
    prior = useRef(value),
    { still } = usePrefs();
  useEffect(() => {
    const old = prior.current;
    prior.current = value;
    if (still || old === value) return;
    const a = animate(old, value, {
      duration: 0.34,
      onUpdate: (n) => {
        if (ref.current) ref.current.textContent = number(Math.round(n));
      },
    });
    return () => a.stop();
  }, [value, still]);
  return <span ref={ref}>{number(value)}</span>;
}
export function Tag({ value }: { value: string }) {
  return (
    <span className={"tag " + value}>
      <i />
      {pretty(value)}
    </span>
  );
}
export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>;
}
export function State({
  query,
  children,
}: {
  query: {
    error?: string;
    data?: unknown;
    pending?: boolean;
    refresh: () => void;
  };
  children?: ReactNode;
}) {
  return (
    <>
      {query.error && (
        <div className="error row wrap" role="alert">
          <AlertCircle />
          {query.error}
          <button type="button" onClick={query.refresh}>
            Retry
          </button>
        </div>
      )}
      {query.data !== undefined ? (
        children
      ) : !query.error && query.pending ? (
        <div className="skeleton" role="status" aria-label="Loading">
          <i />
          <i />
          <i />
        </div>
      ) : null}
    </>
  );
}
export function Feedback({ action }: { action: ReturnType<typeof useAction> }) {
  const m = action.message;
  const { still } = usePrefs();
  return (
    <AnimatePresence>
      {(m || action.pending) && (
        <motion.div
          {...(!still ? fx.pop : {})}
          role={m?.error ? "alert" : "status"}
          className={"feedback row " + (m?.error ? "error" : "")}
        >
          {action.pending ? (
            <LoaderCircle className="spin" />
          ) : m?.error ? (
            <AlertCircle />
          ) : (
            <Check />
          )}
          {m?.text || "Working…"}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
export function Modal({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const d = useRef<HTMLDialogElement>(null);
  const { still } = usePrefs();
  useEffect(() => {
    const el = d.current!;
    el.showModal();
    el.querySelector<HTMLElement>("[data-focus]")?.focus();
    return () => el.close();
  }, []);
  return (
    <dialog
      ref={d}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onPointerDown={(e) => {
        if (e.target === d.current) close();
      }}
    >
      <motion.div {...(!still ? fx.pop : {})} className="dialog-body">
        <div className="bar">
          <h2>{title}</h2>
          <button
            type="button"
            className="icon"
            aria-label="Close"
            onClick={close}
          >
            <X />
          </button>
        </div>
        {children}
      </motion.div>
    </dialog>
  );
}
export function CopyText({ value }: { value: string }) {
  const [status, set] = useState("Copy");
  useEffect(() => {
    if (status === "Copy") return;
    const t = setTimeout(() => set("Copy"), 1800);
    return () => clearTimeout(t);
  }, [status]);
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          set("Copied");
        } catch {
          set("Copy failed");
        }
      }}
    >
      <Copy />
      <span aria-live="polite">{status}</span>
    </button>
  );
}
export function Json({ data }: { data: unknown }) {
  const text = JSON.stringify(data, null, 2);
  return (
    <>
      <div className="bar">
        <h3>Structured data</h3>
        <CopyText value={text} />
      </div>
      <pre>
        {text
          .slice(0, 60000)
          .split(/("(?:[^"\\]|\\.)*":?)/g)
          .map((v, i) =>
            i % 2 ? (
              <span
                key={v + String(i)}
                className={v.endsWith(":") ? "aqua" : "mint"}
              >
                {v}
              </span>
            ) : (
              v
            ),
          )}
        {text.length > 60000
          ? "… Preview truncated. Copy for the full record."
          : ""}
      </pre>
    </>
  );
}
export function Export({ id }: { id?: number }) {
  const { privacyShield } = useAuth();
  const action = useAction();
  function download(kind: string) {
    const path = id
      ? "reports/incident/" + id + "/pdf"
      : "logs/export/siem?format=" + kind;
    void action.run(
      () =>
        api.download(
          path,
          "LogEssential-" +
            (id
              ? "incident-" + id + ".pdf"
              : kind === "cef"
                ? "logs.cef"
                : "logs.jsonl"),
          privacyShield,
        ),
      "Download started",
    );
  }
  return (
    <div className="row wrap">
      {(id ? ["pdf"] : ["ocsf", "cef"]).map((k) => (
        <button
          type="button"
          key={k}
          disabled={action.pending}
          onClick={() => download(k)}
        >
          <Download />
          {k === "ocsf" ? "OCSF JSONL" : k.toUpperCase()}
        </button>
      ))}
      <Feedback action={action} />
    </div>
  );
}
export function Tabs({
  items,
  value,
  change,
  label,
}: {
  items: string[];
  value: string;
  change: (s: string) => void;
  label: string;
}) {
  const { still } = usePrefs();
  return (
    <fieldset className="tabs" aria-label={label}>
      {items.map((v) => (
        <button
          type="button"
          key={v}
          aria-pressed={value === v}
          onClick={() => change(v)}
        >
          {v === value && (
            <motion.i
              layoutId={still ? undefined : label}
              transition={fx.spring}
            />
          )}
          {pretty(v)}
        </button>
      ))}
    </fieldset>
  );
}
