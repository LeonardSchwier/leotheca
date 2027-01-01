import {
  hasActiveUnsavedWork,
  prepareActiveSavesForTransition,
} from "./saveCoordinator";

export const workspaceSaves = {
  prepareForTransition: prepareActiveSavesForTransition,
  hasUnsavedWork: hasActiveUnsavedWork,
};
