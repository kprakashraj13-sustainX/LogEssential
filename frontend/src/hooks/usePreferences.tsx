import {
  createContext,
  useContext,
  useEffect,
  useState,
  ReactNode,
} from "react";
import { MotionConfig, useReducedMotion } from "framer-motion";
import { Scope } from "@/lib/utils";
export const modes = ["Cinematic", "Balanced", "Performance"] as const;
type Mode = (typeof modes)[number];
const Context = createContext<{
  mode: Mode;
  change: (mode: Mode) => void;
  still: boolean;
  scope: Scope;
  setScope: (s: Scope) => void;
  contrast: boolean;
  toggle: () => void;
} | null>(null);
export function Preferences({ children }: { children: ReactNode }) {
  const [mode, update] = useState<Mode>(
    () =>
      modes.find((m) => m === localStorage.getItem("le-visual")) || "Balanced",
  );
  const [scope, setScope] = useState<Scope>({ period: "latest" });
  const [contrast, setContrast] = useState(
    localStorage.getItem("le-contrast") === "true",
  );
  const reduced = useReducedMotion(),
    still = !!reduced || mode === "Performance";
  useEffect(() => {
    document.documentElement.dataset.mode = still ? "Performance" : mode;
    document.documentElement.dataset.contrast = String(contrast);
  }, [mode, still, contrast]);
  function change(m: Mode) {
    update(m);
    localStorage.setItem("le-visual", m);
  }
  function toggle() {
    setContrast(!contrast);
    localStorage.setItem("le-contrast", String(!contrast));
  }
  return (
    <Context.Provider
      value={{ mode, change, still, scope, setScope, contrast, toggle }}
    >
      <MotionConfig
        reducedMotion={still ? "always" : "user"}
        transition={{ duration: still ? 0 : 0.2 }}
      >
        {children}
      </MotionConfig>
    </Context.Provider>
  );
}
export function usePrefs() {
  return useContext(Context)!;
}
