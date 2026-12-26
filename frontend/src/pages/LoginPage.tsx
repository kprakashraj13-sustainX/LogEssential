import { useState, FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { ArrowRight, Eye, EyeOff, KeyRound, UserRound } from "lucide-react";
import { motion } from "framer-motion";
import { Brand, Feedback, fx } from "@/components/ui/primitives";
import { useAction } from "@/hooks/useData";
import { usePrefs } from "@/hooks/usePreferences";
import { useAuth } from "@/hooks/useAuth";
import { api } from "@/services/api";
import CyberBackdrop from "@/components/CyberBackdrop";
import "@/styles/public.css";
export default function LoginPage() {
  const [params, set] = useSearchParams(),
    register = params.get("mode") === "register";
  const [shown, reveal] = useState(false),
    { loginWithToken } = useAuth(),
    navigate = useNavigate(),
    action = useAction(),
    { still } = usePrefs();
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const v = (key: string) => String(f.get(key) || "");
    action.run(async () => {
      const result = register
        ? await api.register({
            username: v("user"),
            password: v("password"),
            email: v("email"),
            full_name: v("name"),
            role: v("role"),
          })
        : await api.login(v("user"), v("password"));
      loginWithToken(result.access_token, result.user);
      navigate("/dashboard", { replace: true });
    }, "Signed in");
  }
  return (
    <main className="public login">
      <header className="public-head">
        <Link to="/">
          <Brand />
        </Link>
        <Link className="muted" to="/">
          Back to overview
        </Link>
      </header>
      <div className="login-grid">
        <div className="login-art">
          <CyberBackdrop />
          <div className="art-caption">
            <span className="marker" />
            Security operations
          </div>
        </div>
        <motion.form
          onSubmit={submit}
          className="panel auth"
          {...(!still ? fx.page : {})}
        >
          <h1>{register ? "Create account" : "Welcome back"}</h1>
          <p className="muted">
            {register
              ? "Choose your workspace role."
              : "Sign in to your security workspace."}
          </p>
          {register && (
            <>
              <label>
                Full name
                <input required name="name" autoComplete="name" />
              </label>
              <label>
                Email address
                <input
                  required
                  type="email"
                  name="email"
                  autoComplete="email"
                />
              </label>
              <label>
                Role
                <select name="role">
                  <option value="analyst">Analyst</option>
                  <option value="viewer">Viewer</option>
                </select>
              </label>
            </>
          )}
          <label>
            Username
            <span className="field">
              <UserRound />
              <input
                name="user"
                autoComplete="username"
                placeholder="Your username"
                required
              />
            </span>
          </label>
          <label htmlFor="pass">Password</label>
          <div className="field pass">
            <KeyRound />
            <input
              id="pass"
              name="password"
              placeholder="Your password"
              required
              type={shown ? "text" : "password"}
              autoComplete={register ? "new-password" : "current-password"}
            />
            <button
              type="button"
              aria-label={shown ? "Hide password" : "Show password"}
              className="icon"
              onClick={() => reveal(!shown)}
            >
              {shown ? <EyeOff /> : <Eye />}
            </button>
          </div>
          <Feedback action={action} />
          <motion.button
            type="submit"
            {...(!still ? fx.tap : {})}
            className="primary"
            disabled={action.pending}
          >
            {register ? "Create account" : "Sign in"}
            <ArrowRight />
          </motion.button>
          <div className="muted small">
            {register ? "Already registered?" : "New to LogEssential?"}{" "}
            <button
              type="button"
              className="link"
              disabled={action.pending}
              onClick={() => {
                set(register ? {} : { mode: "register" });
                reveal(false);
              }}
            >
              {register ? "Sign in" : "Create account"}
            </button>
          </div>
        </motion.form>
      </div>
    </main>
  );
}
