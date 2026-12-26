import { Link } from "react-router-dom";
import {
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  Network,
  ScanLine,
  ShieldCheck,
  Activity,
} from "lucide-react";
import { useState } from "react";
import { Brand, fx } from "@/components/ui/primitives";
import { motion } from "framer-motion";
import CyberBackdrop from "@/components/CyberBackdrop";
import { useAuth } from "@/hooks/useAuth";
import { usePrefs } from "@/hooks/usePreferences";
import "@/styles/public.css";
const tools = [
  [
    ScanLine,
    "Normalize logs",
    "Read Syslog, JSON, CSV and XML events together.",
  ],
  [
    Network,
    "Connect events",
    "Find activity linked by account or source address.",
  ],
  [
    ShieldCheck,
    "Verify evidence",
    "Compare archived files with their SHA-256 digests.",
  ],
] as const;
export default function LandingPage() {
  const { user } = useAuth(),
    { still } = usePrefs(),
    [lines, output] = useState<string[]>([
      "Sample terminal · Enter help for commands.",
    ]);
  const target = user ? "/dashboard" : "/login";
  return (
    <main id="start" className="public">
      <header className="public-head">
        <Link to="/">
          <Brand />
        </Link>
        <nav>
          <a href="#platform">Platform</a>
          <a href="#workflow">Workflow</a>
          <a href="#evidence">Evidence</a>
        </nav>
        <Link to={target} className="button">
          {user ? "Workspace" : "Sign in"}
          <ArrowUpRight />
        </Link>
      </header>
      <div className="hero">
        <motion.div className="pitch" {...(!still ? fx.page : {})}>
          <div className="art-caption">
            <span className="marker" />
            Security operations platform
          </div>
          <h1>
            Every log tells
            <br />a <span>story.</span>
          </h1>
          <p>
            Bring scattered logs into one workspace. Trace suspicious activity
            across systems and verify the evidence behind each incident.
          </p>
          <div className="row wrap">
            <Link to={target} className="button primary">
              Open workspace <ArrowRight />
            </Link>
            <a className="button plain" href="#platform">
              Explore platform
              <ArrowDown />
            </a>
          </div>
        </motion.div>
        <CyberBackdrop />
      </div>
      <div id="platform" className="strip">
        {tools.map(([Icon, name, description]) => (
          <section key={name}>
            <Icon />
            <div>
              <h2>{name}</h2>
              <p>{description}</p>
            </div>
          </section>
        ))}
      </div>
      <section className="public-section cols" id="workflow">
        <div>
          <Activity className="mint" />
          <h2>Trace a sign-in</h2>
          <p>
            Follow a record from a source file to the incident timeline. Try the
            example terminal to see how each step works.
          </p>
        </div>
        <form
          className="panel terminal"
          onSubmit={(e) => {
            e.preventDefault();
            const field = e.currentTarget.elements.namedItem(
              "cmd",
            ) as HTMLInputElement;
            const cmd = field.value.trim();
            if (!cmd) return;
            const answer: Record<string, string> = {
              help: "scan · evidence · status · clear",
              status: "Example only. Sign in for live source status.",
              scan: "Sample sshd event → failed login → Authentication (3002)",
              evidence:
                "The vault compares the database and file against the stored digest.",
            };
            output(
              cmd === "clear"
                ? []
                : [
                    ...lines,
                    "$ " + cmd,
                    Object.hasOwnProperty.call(answer, cmd)
                      ? answer[cmd]
                      : "Enter help for commands.",
                  ].slice(-6),
            );
            field.value = "";
          }}
        >
          <div aria-live="polite">
            {lines.map((line, i) => (
              <div key={line + String(i)}>{line}</div>
            ))}
          </div>
          <label className="row">
            ${" "}
            <input
              aria-label="Example command"
              name="cmd"
              autoComplete="off"
              maxLength={70}
              placeholder="help"
            />
          </label>
        </form>
      </section>
      <section className="public-section" id="evidence">
        <h2>Keep the original in reach</h2>
        <p>
          Connect events to their source files, review the timeline and download
          an incident report for handover.
        </p>
        <Link className="link" to={user ? "/evidence" : "/login?mode=register"}>
          {user ? "Review evidence" : "Create an account"} <ArrowRight />
        </Link>
      </section>
      <footer className="public-head">
        <Link to="/">
          <Brand />
        </Link>
        <a href="#start">Back to top ↑</a>
      </footer>
    </main>
  );
}
