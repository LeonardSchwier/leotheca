import { signal } from "@preact/signals";

export interface OutlineRevealRequest {
  from: number;
  to: number;
  requestId: number;
}

export const outlineRevealRequest = signal<OutlineRevealRequest | null>(null);

let nextRequestId = 1;

export function requestOutlineReveal(from: number, to: number): void {
  outlineRevealRequest.value = { from, to, requestId: nextRequestId++ };
}

export interface OutlineInsertRequest {
  text: string;
  requestId: number;
}

export const outlineInsertRequest = signal<OutlineInsertRequest | null>(null);

let nextInsertRequestId = 1;

export function requestOutlineInsert(text: string): void {
  outlineInsertRequest.value = { text, requestId: nextInsertRequestId++ };
}
