import { signal } from "@preact/signals";

export const workspaceSwitcherOpenRequest = signal(0);
export const workspaceAddRequest = signal(0);
export const workspaceManageRequest = signal(0);

export function requestWorkspaceSwitcherOpen(): void {
  workspaceSwitcherOpenRequest.value++;
}

export function requestWorkspaceAdd(): void {
  workspaceAddRequest.value++;
}

export function requestWorkspaceManage(): void {
  workspaceManageRequest.value++;
}
