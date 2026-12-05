import { useState } from "preact/hooks";
import {
  activateWorkspaceProfile,
  activeWorkspaceId,
  addWorkspaceFromPicker,
  relinkWorkspaceProfile,
  workspaceProfiles,
  workspaceSelectionError,
  WorkspaceRelinkConflictError,
} from "./store";
import { workspaceIconGlyph } from "./WorkspaceSwitcher";
import { t } from "../i18n";

function reportRelinkFailure(error: unknown): void {
  if (error instanceof WorkspaceRelinkConflictError) {
    window.alert(
      t("welcome.relinkConflict", { name: error.conflictingProfileName }),
    );
    return;
  }
  window.alert(t("welcome.relinkFailed"));
}

export function WelcomeDialog() {
  const [loading, setLoading] = useState(false);
  const [activatingId, setActivatingId] = useState<string | null>(null);
  const [relinking, setRelinking] = useState(false);

  const profiles = workspaceProfiles.value;
  const activeProfile = profiles.find((p) => p.id === activeWorkspaceId.value);
  const otherProfiles = profiles.filter(
    (p) => p.id !== activeWorkspaceId.value,
  );

  const handleChoose = async () => {
    setLoading(true);
    workspaceSelectionError.value = null;
    try {
      await addWorkspaceFromPicker();
    } catch {
      if (!workspaceSelectionError.value) {
        workspaceSelectionError.value = t("welcome.couldNotOpenFolder");
      }
    } finally {
      setLoading(false);
    }
  };

  const handleActivate = async (id: string) => {
    setActivatingId(id);
    workspaceSelectionError.value = null;
    try {
      await activateWorkspaceProfile(id);
    } catch {
    } finally {
      setActivatingId(null);
    }
  };

  const handleRelink = async (id: string) => {
    setRelinking(true);
    try {
      await relinkWorkspaceProfile(id);
    } catch (error) {
      reportRelinkFailure(error);
    } finally {
      setRelinking(false);
    }
  };

  if (profiles.length === 0) {
    return (
      <div class="modal-overlay">
        <div class="modal welcome-dialog">
          <h2>{t("welcome.title")}</h2>
          <p>{t("welcome.chooseFolderHint")}</p>
          {workspaceSelectionError.value && (
            <p role="alert" class="settings-error">
              {workspaceSelectionError.value}
            </p>
          )}
          <button onClick={handleChoose} disabled={loading}>
            {loading ? t("welcome.openingPicker") : t("welcome.chooseFolder")}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div class="modal-overlay">
      <div class="modal welcome-dialog workspace-launcher">
        {activeProfile ? (
          <>
            <h2>{t("welcome.failedTitle", { name: activeProfile.name })}</h2>
            <p>{t("welcome.failedBody")}</p>
            {workspaceSelectionError.value && (
              <p role="alert" class="settings-error">
                {workspaceSelectionError.value}
              </p>
            )}
            <div class="workspace-launcher-actions">
              <button
                onClick={() => void handleActivate(activeProfile.id)}
                disabled={activatingId === activeProfile.id}
              >
                {activatingId === activeProfile.id
                  ? t("welcome.retrying")
                  : t("welcome.retry")}
              </button>
              <button
                onClick={() => void handleRelink(activeProfile.id)}
                disabled={relinking}
              >
                {relinking ? t("welcome.relinking") : t("welcome.relink")}
              </button>
            </div>
          </>
        ) : (
          <>
            <h2>{t("welcome.openWorkspace")}</h2>
            {workspaceSelectionError.value && (
              <p role="alert" class="settings-error">
                {workspaceSelectionError.value}
              </p>
            )}
          </>
        )}
        {otherProfiles.length > 0 && (
          <>
            <p class="workspace-launcher-label">
              {activeProfile
                ? t("welcome.orOpenDifferent")
                : t("welcome.recentWorkspaces")}
            </p>
            <div
              class="workspace-launcher-list"
              role="list"
              aria-label={t("welcome.recentWorkspaces")}
            >
              {otherProfiles.map((profile) => (
                <div
                  class="workspace-switcher-row"
                  role="listitem"
                  key={profile.id}
                >
                  <button
                    class="workspace-switcher-row-button"
                    onClick={() => void handleActivate(profile.id)}
                    disabled={activatingId === profile.id}
                  >
                    <span class="workspace-switcher-icon" aria-hidden="true">
                      {workspaceIconGlyph(profile.icon)}
                    </span>
                    <span class="workspace-switcher-row-name">
                      {profile.name}
                    </span>
                  </button>
                </div>
              ))}
            </div>
          </>
        )}
        <button onClick={handleChoose} disabled={loading}>
          {loading ? t("welcome.openingPicker") : t("welcome.addWorkspace")}
        </button>
      </div>
    </div>
  );
}
