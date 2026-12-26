import React, { createContext, useContext, useEffect, useState } from "react";
import { api, AuthUser, getToken, setToken } from "@/services/api";

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  privacyShield: boolean;
  setPrivacyShield: (val: boolean) => void;
  loginWithToken: (token: string, user: AuthUser) => void;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [privacyShield, setPrivacyShield] = useState(true);

  useEffect(() => {
    const token = getToken();
    if (!token) {
      setLoading(false);
      return;
    }
    const timer = setTimeout(
      () =>
        api
          .me()
          .then((u) => {
            if (getToken() === token) {
              setPrivacyShield(u.privacy_shield_default ?? true);
              setUser(u);
            }
          })
          .catch(() => {
            if (getToken() === token) setToken(null);
          })
          .finally(() => setLoading(false)),
      0,
    );
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    const end = () => {
      setToken(null);
      setUser(null);
      setPrivacyShield(true);
    };
    window.addEventListener("session-ended", end);
    return () => window.removeEventListener("session-ended", end);
  }, []);
  const loginWithToken = (token: string, nextUser: AuthUser) => {
    setToken(token);
    setPrivacyShield(nextUser.privacy_shield_default ?? true);
    setUser(nextUser);
  };

  const logout = () => {
    setToken(null);
    setPrivacyShield(true);
    setUser(null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        privacyShield,
        setPrivacyShield,
        loginWithToken,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
