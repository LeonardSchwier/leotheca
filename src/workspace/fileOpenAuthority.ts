import { workspaceTransitions } from "./workspaceTransition";

let fileOpenGeneration = 0;

export interface FileOpenAuthority {
  generation: number;
  transitionGeneration: number;
}

export function beginFileOpenAuthority(): FileOpenAuthority {
  return {
    generation: ++fileOpenGeneration,
    transitionGeneration: workspaceTransitions.currentGeneration(),
  };
}

export function isCurrentFileOpen(authority: FileOpenAuthority): boolean {
  return (
    authority.generation === fileOpenGeneration &&
    authority.transitionGeneration === workspaceTransitions.currentGeneration()
  );
}
