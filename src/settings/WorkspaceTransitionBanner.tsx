import { useState } from "preact/hooks";
import { workspaceTransitionRecovery } from "./store";
import { workspaceTransitions } from "../workspace/workspaceTransition";
import type { WorkspaceTransitionRecoveryAction } from "../workspace/workspaceTransitionRecovery";
import { confirmAction } from "../app/confirmDialog";

const ACTION_LABELS: Record<WorkspaceTransitionRecoveryAction["id"], string> = {
  retry: "Retry",
  discard: "Switch without saving",
  relink: "Relink folder",
  "grant-access": "Grant access again",
  "open-another": "Open another workspace",
  forget: "Forget this workspace",
};

export function WorkspaceTransitionBanner() {
  const [busy, setBusy] = useState<
    WorkspaceTransitionRecoveryAction["id"] | null
  >(null);
  const recovery = workspaceTransitionRecovery.value;
  if (!recovery) return null;

  const run = async (
    id: WorkspaceTransitionRecoveryAction["id"],
    action: () => Promise<unknown>,
  ) => {
    setBusy(id);
    try {
      await action();
    } catch {
    } finally {
      setBusy(null);
    }
  };

  const handleAction = async (action: WorkspaceTransitionRecoveryAction) => {
    if (action.id === "discard") {
      if (!recovery.discard) return;
      const confirmed = await confirmAction({
        title: "Switch without saving",
        message:
          "Unsaved changes in this workspace will be lost. Switch anyway?",
        confirmLabel: "Switch anyway",
        danger: true,
      });
      if (!confirmed) return;
      void run("discard", recovery.discard);
      return;
    }
    const handler =
      action.id === "retry"
        ? recovery.retry
        : action.id === "relink" || action.id === "grant-access"
          ? recovery.relink
          : action.id === "open-another"
            ? recovery.openAnother
            : recovery.forget;
    if (!handler) return;
    void run(action.id, handler);
  };

  return (
    <div class="workspace-transition-banner" role="alert">
      <p class="workspace-transition-banner-message">
        Couldn't switch to "{recovery.targetProfileName}": {recovery.message}
      </p>
      <div class="workspace-transition-banner-actions">
        {recovery.actions.map((action) => (
          <button
            key={action.id}
            class={
              action.id === "discard"
                ? "workspace-transition-banner-danger"
                : undefined
            }
            onClick={() => void handleAction(action)}
            disabled={busy !== null}
          >
            {busy === action.id ? "Working…" : ACTION_LABELS[action.id]}
          </button>
        ))}
        <button
          class="workspace-transition-banner-dismiss"
          aria-label="Dismiss"
          onClick={() => {
            workspaceTransitions.state.value = { status: "idle" };
          }}
          disabled={busy !== null}
        >
          ×
        </button>
      </div>
    </div>
  );
}
