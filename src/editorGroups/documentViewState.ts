export interface DocumentViewState {
  anchor: number;
  head: number;
  scrollTop: number;
  docLength: number;
}

const MAX_ENTRIES = 200;
const cache = new Map<string, DocumentViewState>();

export function saveDocumentViewState(
  path: string,
  state: DocumentViewState,
): void {
  cache.delete(path);
  cache.set(path, state);
  while (cache.size > MAX_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest === undefined) break;
    cache.delete(oldest);
  }
}

export function getDocumentViewState(
  path: string,
  currentDocLength: number,
): DocumentViewState | undefined {
  const state = cache.get(path);
  if (!state || state.docLength !== currentDocLength) return undefined;
  return state;
}

export function clearDocumentViewState(path: string): void {
  cache.delete(path);
}

export function __resetDocumentViewStateForTests(): void {
  cache.clear();
}
