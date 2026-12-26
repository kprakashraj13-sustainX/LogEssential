import { Suspense, useEffect, useState } from "react";
import {
  Link,
  NavLink,
  useLocation,
  useNavigate,
  useOutlet,
} from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import {
  Bell,
  CalendarDays,
  ChevronDown,
  Eye,
  EyeOff,
  Gauge,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
} from "lucide-react";
import { Brand, Modal, fx } from "@/components/ui/primitives";
import Palette, {
  CustomRange,
  Notifications,
  useLinks,
} from "@/components/AdvancedOperations";
import { useAuth } from "@/hooks/useAuth";
import { usePrefs } from "@/hooks/usePreferences";
import { useLive } from "@/services/live";
import { ranges, Period } from "@/lib/utils";

function Connection() {
  const status = useLive();
  return (
    <span
      role="status"
      title={"Event stream · " + status}
      aria-label={"Event stream · " + status}
      className={"connection " + (status === "Connected" ? "mint" : "warning")}
    >
      <span className="dot" />
      <span>{status}</span>
    </span>
  );
}
function Idle() {
  const [warning, set] = useState(false);
  useEffect(() => {
    let alert: number, exit: number;
    function reset() {
      clearTimeout(alert);
      clearTimeout(exit);
      set(false);
      alert = window.setTimeout(() => set(true), 840000);
      exit = window.setTimeout(
        () => window.dispatchEvent(new Event("session-ended")),
        900000,
      );
    }
    const events = ["pointerdown", "keydown", "scroll"];
    events.forEach((k) => void window.addEventListener(k, reset, true));
    reset();
    return () => {
      events.forEach((k) => void window.removeEventListener(k, reset, true));
      clearTimeout(alert);
      clearTimeout(exit);
    };
  }, []);
  return warning ? (
    <div className="idle" role="alert">
      Signing out in a minute due to inactivity.{" "}
      <button
        type="button"
        onClick={() => window.dispatchEvent(new Event("keydown"))}
      >
        Stay signed in
      </button>
    </div>
  ) : null;
}
export default function DashboardLayout() {
  const { user, logout, privacyShield, setPrivacyShield } = useAuth(),
    { still, scope, setScope } = usePrefs(),
    loc = useLocation(),
    navigate = useNavigate(),
    nav = useLinks(),
    outlet = useOutlet();
  const [compact, fold] = useState(localStorage.getItem("le-nav") === "small"),
    [popup, show] = useState(""),
    [unread, count] = useState(0);
  const close = () => show("");
  const pageTitle = nav.find(([u]) => u === loc.pathname)?.[1] || "Workspace";
  useEffect(() => {
    show("");
    document.title = pageTitle + " · LogEssential";
    window.scrollTo(0, 0);
  }, [pageTitle]);
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        show((p) => (p === "search" ? "" : "search"));
      }
    }
    function ingest(e: Event) {
      count((n) => Math.min(99, n + (e as CustomEvent).detail.alerts));
    }
    window.addEventListener("keydown", key);
    window.addEventListener("logsentinel:ingest_update", ingest);
    return () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener("logsentinel:ingest_update", ingest);
    };
  }, []);
  function exit() {
    logout();
    navigate("/login", { replace: true });
  }
  function menu(mini = false) {
    return (
      <nav aria-label="Workspace">
        {nav.map(([url, name, Icon]) => (
          <div key={url}>
            {["/dashboard", "/sources", "/settings"].includes(url) && (
              <div className="nav-group">
                {mini
                  ? ""
                  : url === "/dashboard"
                    ? "Monitor"
                    : url === "/sources"
                      ? "Data management"
                      : "System"}
              </div>
            )}
            <NavLink to={url} title={name} aria-label={name} onClick={close}>
              {loc.pathname === url && (
                <motion.span
                  layoutId={still ? undefined : "active-nav"}
                  className="selected-nav"
                  transition={fx.spring}
                />
              )}
              <Icon />
              {!mini && name}
            </NavLink>
          </div>
        ))}
      </nav>
    );
  }
  const initials = user?.full_name
    .split(" ")
    .map((w) => w[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
  const timed = ["/dashboard", "/logs", "/ai-insights", "/threats"].includes(
    loc.pathname,
  );
  return (
    <div className={"shell " + (compact ? "compact" : "")}>
      <a className="skip" href="#content">
        Skip to content
      </a>
      <aside className="sidebar">
        <Link
          className="logo"
          aria-label="LogEssential overview"
          to="/dashboard"
        >
          <Brand small={compact} />
        </Link>
        {menu(compact)}
        <button
          type="button"
          className="plain nav-toggle"
          title={compact ? "Expand navigation" : "Collapse sidebar"}
          aria-label={compact ? "Expand navigation" : "Collapse sidebar"}
          onClick={() => {
            fold(!compact);
            localStorage.setItem("le-nav", compact ? "full" : "small");
          }}
        >
          {compact ? (
            <PanelLeftOpen />
          ) : (
            <>
              <PanelLeftClose />
              Collapse sidebar
            </>
          )}
        </button>
        <div className="identity">
          <button
            type="button"
            className="avatar"
            aria-label={initials + " profile"}
            onClick={() => show("account")}
          >
            {initials}
          </button>
          {!compact && (
            <>
              <div className="who">
                <strong>{user?.full_name}</strong>
                <small>{user?.role}</small>
              </div>
              <button
                type="button"
                title="Sign out"
                aria-label="Sign out"
                className="icon"
                onClick={exit}
              >
                <LogOut />
              </button>
            </>
          )}
        </div>
      </aside>
      <div className="canvas">
        <header className="toolbar">
          <button
            type="button"
            className="icon mobile-menu"
            aria-label="Open navigation"
            onClick={() => show("menu")}
          >
            <Menu />
          </button>
          <button
            type="button"
            className="search"
            onClick={() => show("search")}
            aria-label="Search workspace… Ctrl K"
          >
            <Search />
            <span>Search workspace…</span>
            <kbd>Ctrl K</kbd>
          </button>
          <div className="spacer" />
          <Connection />
          {timed && (
            <label className="range">
              <CalendarDays />
              <select
                aria-label="Time range"
                value={scope.period === "custom" ? "" : scope.period}
                onChange={(e) => {
                  if (e.target.value === "custom") show("range");
                  else setScope({ period: e.target.value as Period });
                }}
              >
                {scope.period === "custom" && (
                  <option value="" disabled>
                    Custom UTC
                  </option>
                )}
                {Object.entries(ranges).map(([v, label]) => (
                  <option key={v} value={v}>
                    {label}
                  </option>
                ))}
              </select>
              <ChevronDown />
            </label>
          )}
          <button
            type="button"
            className={"icon shield " + (privacyShield ? "mint" : "warning")}
            onClick={() => setPrivacyShield(!privacyShield)}
            title={privacyShield ? "Privacy shield on" : "Privacy shield off"}
            aria-pressed={privacyShield}
            aria-label="Privacy shield"
          >
            {privacyShield ? <EyeOff /> : <Eye />}
          </button>
          <button
            type="button"
            className="icon bell"
            aria-label={"Notifications, " + unread + " new"}
            onClick={() => {
              show("alerts");
              count(0);
            }}
          >
            <Bell />
            {unread > 0 && <b>{unread}</b>}
          </button>
          <button
            type="button"
            className="avatar"
            aria-label={initials + " user controls"}
            onClick={() => show("account")}
          >
            {initials}
          </button>
        </header>
        <main id="content" tabIndex={-1}>
          <AnimatePresence initial={false} mode="popLayout">
            <motion.div
              key={loc.pathname}
              {...(!still ? fx.page : {})}
              className="stack"
            >
              {outlet}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>
      <Idle />
      {popup === "search" && (
        <Suspense fallback={null}>
          <Palette close={close} custom={() => show("range")} />
        </Suspense>
      )}
      {popup === "range" && <CustomRange close={close} />}
      {popup === "alerts" && <Notifications close={close} />}
      {popup === "menu" && (
        <Modal title="LogEssential" close={close}>
          {menu()}
          <button type="button" onClick={exit}>
            <LogOut />
            Sign out
          </button>
        </Modal>
      )}
      {popup === "account" && (
        <Modal title="Your workspace" close={close}>
          <div className="stack">
            <strong>
              {user?.full_name} · {user?.role}
            </strong>
            <Link className="button" to="/settings" onClick={close}>
              Preferences and settings
            </Link>
            <button
              type="button"
              onClick={() => setPrivacyShield(!privacyShield)}
            >
              Privacy shield {privacyShield ? "on · Disable" : "off · Enable"}
            </button>
            <details>
              <summary>
                <Gauge /> Browser performance
              </summary>
              <p>
                {Math.round(
                  (
                    performance.getEntriesByType(
                      "navigation",
                    )[0] as PerformanceNavigationTiming
                  )?.domContentLoadedEventEnd || 0,
                )}{" "}
                ms to load the document ·{" "}
                {performance.getEntriesByType("resource").length} resources
              </p>
            </details>
            <button type="button" onClick={exit}>
              <LogOut />
              Sign out
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
