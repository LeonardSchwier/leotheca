import { signal } from "@preact/signals";

export interface BlockLinkCopyRequest {
  requestId: number;
}

export const blockLinkCopyRequest = signal<BlockLinkCopyRequest | null>(null);

let nextRequestId = 1;

export function requestCopyBlockLinkAtCursor(): void {
  blockLinkCopyRequest.value = { requestId: nextRequestId++ };
}

export interface BlockLinkCreateRequest {
  requestId: number;
}

export const blockLinkCreateRequest = signal<BlockLinkCreateRequest | null>(
  null,
);

let nextCreateRequestId = 1;

export function requestCreateBlockLinkAtCursor(): void {
  blockLinkCreateRequest.value = { requestId: nextCreateRequestId++ };
}
