import type { WorkspaceTransitionPhase } from "./workspaceTransition";

export type WorkspaceTransitionErrorKind =
  | "save_failed"
  | "permission_missing"
  | "workspace_missing"
  | "global_config_save_failed"
  | "unknown";

export function classifyTransitionErrorKind(
  phase: WorkspaceTransitionPhase,
  isAndroid: boolean,
): WorkspaceTransitionErrorKind {
  switch (phase) {
    case "save":
      return "save_failed";
    case "access":
      return isAndroid ? "permission_missing" : "workspace_missing";
    case "global-config":
      return "global_config_save_failed";
    case "settings":
      return "unknown";
  }
}

export interface WorkspaceTransitionRecoveryAction {
  id:
    "retry" | "discard" | "relink" | "grant-access" | "open-another" | "forget";
  label: string;
}

export function recoveryActionsFor(
  kind: WorkspaceTransitionErrorKind,
): WorkspaceTransitionRecoveryAction[] {
  switch (kind) {
    case "save_failed":
      return [
        { id: "retry", label: "Retry" },
        { id: "discard", label: "Switch without saving" },
      ];
    case "permission_missing":
      return [
        { id: "grant-access", label: "Grant access again" },
        { id: "open-another", label: "Open another workspace" },
        { id: "forget", label: "Forget this workspace" },
      ];
    case "workspace_missing":
      return [
        { id: "retry", label: "Retry" },
        { id: "relink", label: "Relink folder" },
        { id: "open-another", label: "Open another workspace" },
        { id: "forget", label: "Forget this workspace" },
      ];
    case "global_config_save_failed":
    case "unknown":
      return [{ id: "retry", label: "Retry" }];
  }
}
