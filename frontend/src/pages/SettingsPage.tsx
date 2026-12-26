import { AuthUser, Settings, post } from "@/services/api";
import { useAuth } from "@/hooks/useAuth";
import { useAction, useData } from "@/hooks/useData";
import { modes, usePrefs } from "@/hooks/usePreferences";
import {
  Heading,
  Panel,
  State,
  Tabs,
  Feedback,
} from "@/components/ui/primitives";
export default function SettingsPage() {
  const { user, privacyShield, setPrivacyShield } = useAuth(),
    admin = user?.role === "admin",
    prefs = usePrefs();
  const settings = useData<Settings>("settings"),
    users = useData<AuthUser[]>(admin ? "auth/users" : null),
    action = useAction(),
    role = useAction(),
    s = settings.data;
  return (
    <>
      <Heading
        title="Settings"
        info="Personal display choices are stored on this device."
      />
      <div className="cols">
        <Panel title="Appearance">
          <div className="stack">
            <Tabs
              items={[...modes]}
              value={prefs.mode}
              label="Visual performance"
              change={(m) => prefs.change(m as typeof prefs.mode)}
            />
            <p className="muted">
              {prefs.still
                ? "Static graphics and minimal transitions. Reduced motion takes priority."
                : prefs.mode === "Balanced"
                  ? "Lightweight motion and lower rendering resolution."
                  : "More particles and higher resolution graphics."}
            </p>
            <label className="check">
              <input
                type="checkbox"
                checked={prefs.contrast}
                onChange={prefs.toggle}
              />
              High contrast
            </label>
            <label className="check">
              <input
                type="checkbox"
                checked={privacyShield}
                onChange={(e) => setPrivacyShield(e.target.checked)}
              />
              Privacy shield for this session
            </label>
            <small>
              Mask accounts and addresses in analyst views, reports and exports.
              Review free text before sharing.
            </small>
          </div>
        </Panel>
        <Panel title="Deployment">
          <State query={settings}>
            {s && (
              <div className="stack">
                <p>
                  {s.database_engine} · OCSF {s.ocsf_version}
                </p>
                <p>{s.ml_engine}</p>
                <label className="check">
                  <input
                    type="checkbox"
                    checked={s.offline_mode}
                    disabled={!admin || action.pending}
                    onChange={() =>
                      action.run(async () => {
                        await post(
                          "settings",
                          { offline_mode: !s.offline_mode },
                          "PATCH",
                        );
                        settings.refresh();
                      })
                    }
                  />
                  Offline mode preference
                </label>
                <small>
                  Inference runs locally. This flag records the deployment
                  preference and does not control network access.
                </small>
                {admin && (
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={s.privacy_shield_default}
                      disabled={action.pending}
                      onChange={() =>
                        action.run(async () => {
                          await post(
                            "settings",
                            {
                              privacy_shield_default: !s.privacy_shield_default,
                            },
                            "PATCH",
                          );
                          settings.refresh();
                        })
                      }
                    />
                    Enable shield for new sessions
                  </label>
                )}
                <Feedback action={action} />
              </div>
            )}
          </State>
        </Panel>
      </div>
      {admin && (
        <Panel title="Users and roles">
          <Feedback action={role} />
          <State query={users}>
            {users.data?.map((u) => (
              <div className="record" key={u.id}>
                <div className="grow">
                  <strong>{u.full_name}</strong>
                  <div className="muted">{u.email}</div>
                </div>
                <select
                  aria-label={"Role for " + u.username}
                  disabled={role.pending || u.id === user.id}
                  value={u.role}
                  onChange={(e) => {
                    const value = e.target.value;
                    role.run(async () => {
                      await post(
                        "auth/users/" + u.id + "/role",
                        { role: value },
                        "PATCH",
                      );
                      users.refresh();
                    }, "Role updated");
                  }}
                >
                  {["viewer", "analyst", "admin"].map((k) => (
                    <option key={k}>{k}</option>
                  ))}
                </select>
              </div>
            ))}
          </State>
        </Panel>
      )}
    </>
  );
}
