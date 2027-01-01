import "./welcome.css";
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

function Notebook() {
  return (
    <svg
      class="welcome-book"
      viewBox="0 0 160 100"
      fill="none"
      stroke="currentColor"
      stroke-width="1.8"
      stroke-linejoin="round"
      stroke-linecap="round"
      aria-hidden="true"
    >
      <circle
        cx="80"
        cy="48"
        r="46"
        fill="var(--color-accent-soft)"
        stroke="none"
      />
      <path
        d="M13 29L67 40H93L147 29V87L91 94H69L13 87Z"
        fill="var(--color-accent-soft)"
      />
      <path
        d="M80 34Q58 20 20 22V81Q57 79 80 90Q103 79 140 81V22Q102 20 80 34Z"
        fill="var(--bg-raised)"
      />
      <path
        d="M80 34V90M32 36Q49 36 66 42M32 46Q49 46 66 52M32 56Q43 56 53 59M94 61Q110 55 128 55M94 71Q104 67 114 66"
        opacity=".65"
      />
      <path d="M112 23V45L119 39L126 45V22Z" fill="currentColor" />
    </svg>
  );
}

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
      <div class="modal-overlay welcome-screen">
        <div
          class="modal welcome-dialog"
          role="dialog"
          aria-labelledby="welcome-title"
        >
          <Notebook />
          <h2 id="welcome-title">{t("welcome.title")}</h2>
          <p>{t("welcome.chooseFolderHint")}</p>
          {workspaceSelectionError.value && (
            <p role="alert" class="settings-error">
              {workspaceSelectionError.value}
            </p>
          )}
          <button
            class="welcome-primary"
            onClick={handleChoose}
            disabled={loading}
          >
            {loading ? t("welcome.openingPicker") : t("welcome.chooseFolder")}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div class="modal-overlay welcome-screen">
      <div
        class="modal welcome-dialog workspace-launcher"
        role="dialog"
        aria-labelledby="welcome-title"
      >
        {activeProfile ? (
          <>
            <h2 id="welcome-title">
              {t("welcome.failedTitle", { name: activeProfile.name })}
            </h2>
            <p>{t("welcome.failedBody")}</p>
            {workspaceSelectionError.value && (
              <p role="alert" class="settings-error">
                {workspaceSelectionError.value}
              </p>
            )}
            <div class="workspace-launcher-actions">
              <button
                class="welcome-primary"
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
            <h2 id="welcome-title">{t("welcome.openWorkspace")}</h2>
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
