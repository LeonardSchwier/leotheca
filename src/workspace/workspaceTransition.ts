import { signal } from "@preact/signals";

export type WorkspaceReset = () => void;

export type WorkspaceTransitionPhase =
  "save" | "access" | "settings" | "global-config";

export type WorkspaceTransitionState =
  | { status: "idle" }
  | { status: "saving"; targetProfileId: string | null }
  | { status: "opening"; targetProfileId: string }
  | {
      status: "error";
      targetProfileId: string | null;
      phase: WorkspaceTransitionPhase;
      message: string;
    };

export interface WorkspaceTransitionSteps<T> {
  prepareOutgoing: () => Promise<void>;
  connectIncoming: () => Promise<void>;
  loadIncoming: () => Promise<T>;
  publishIncoming: (loaded: T) => void;
  publishFailure?: (
    error: unknown,
    phase: WorkspaceTransitionPhase,
    isCurrent: () => boolean,
  ) => void | Promise<void>;
  afterPublish?: (isCurrent: () => boolean) => Promise<void>;
}

function errorMessage(error: unknown): string {
  return error instanceof Error && error.message
    ? error.message
    : "Something went wrong.";
}

export function createWorkspaceTransitionCoordinator() {
  let generation = 0;
  const resets = new Set<WorkspaceReset>();
  const state = signal<WorkspaceTransitionState>({ status: "idle" });

  function registerReset(reset: WorkspaceReset): () => void {
    resets.add(reset);
    return () => resets.delete(reset);
  }

  function currentGeneration(): number {
    return generation;
  }

  async function run<T>(
    steps: WorkspaceTransitionSteps<T>,
    targetProfileId: string | null = null,
  ): Promise<boolean> {
    const mine = ++generation;
    const isCurrent = () => generation === mine;
    let phase: WorkspaceTransitionPhase = "save";

    state.value = { status: "saving", targetProfileId };
    try {
      await steps.prepareOutgoing();
      if (!isCurrent()) return false;

      for (const reset of resets) reset();
      if (!isCurrent()) return false;

      phase = "access";
      if (targetProfileId !== null)
        state.value = { status: "opening", targetProfileId };
      await steps.connectIncoming();
      if (!isCurrent()) return false;

      phase = "settings";
      const loaded = await steps.loadIncoming();
      if (!isCurrent()) return false;

      steps.publishIncoming(loaded);
      if (!isCurrent()) return false;

      state.value = { status: "idle" };
      if (steps.afterPublish) {
        phase = "global-config";
        await steps.afterPublish(isCurrent);
      }
      return isCurrent();
    } catch (error) {
      if (!isCurrent()) return false;
      for (const reset of resets) reset();
      state.value = {
        status: "error",
        targetProfileId,
        phase,
        message: errorMessage(error),
      };
      await steps.publishFailure?.(error, phase, isCurrent);
      throw error;
    }
  }

  return { run, registerReset, currentGeneration, state };
}

export const workspaceTransitions = createWorkspaceTransitionCoordinator();
