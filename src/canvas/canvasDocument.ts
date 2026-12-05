import {
  dirname,
  isPathWithinWorkspace,
  resolvePathWithinWorkspace,
} from "../workspace/paths";

export interface CanvasNode {
  id: string;
  text: string;
  x: number;
  y: number;
  filePath?: string;
}

export interface CanvasEdge {
  from: string;
  to: string;
}

export interface CanvasDocument {
  nodes: CanvasNode[];
  edges: CanvasEdge[];
}

export const CANVAS_VERSION = 1;

function isValidNode(entry: unknown): entry is CanvasNode {
  if (typeof entry !== "object" || entry === null || Array.isArray(entry))
    return false;
  const candidate = entry as Record<string, unknown>;
  return (
    typeof candidate.id === "string" &&
    candidate.id !== "" &&
    typeof candidate.text === "string" &&
    typeof candidate.x === "number" &&
    typeof candidate.y === "number" &&
    (candidate.filePath === undefined || typeof candidate.filePath === "string")
  );
}

function isRetainableRecord(entry: unknown): entry is Record<string, unknown> {
  return typeof entry === "object" && entry !== null && !Array.isArray(entry);
}

function recordId(entry: Record<string, unknown>): string | null {
  return typeof entry.id === "string" && entry.id !== "" ? entry.id : null;
}

function isValidEdgeShape(entry: unknown): entry is CanvasEdge {
  if (typeof entry !== "object" || entry === null || Array.isArray(entry))
    return false;
  const candidate = entry as Record<string, unknown>;
  return (
    typeof candidate.from === "string" &&
    typeof candidate.to === "string" &&
    candidate.from !== candidate.to
  );
}

export interface DecodedCanvas {
  document: CanvasDocument;
  extraFields: Record<string, unknown>;
  unknownNodes: Record<string, unknown>[];
  unknownEdges: Record<string, unknown>[];
}

export function decodeCanvas(source: string): DecodedCanvas | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(source);
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed))
    return null;
  const record = parsed as Record<string, unknown>;

  const rawNodes = record.nodes;
  if (rawNodes !== undefined && !Array.isArray(rawNodes)) return null;
  const rawEdges = record.edges;
  if (rawEdges !== undefined && !Array.isArray(rawEdges)) return null;

  const nodes: CanvasNode[] = [];
  const unknownNodes: Record<string, unknown>[] = [];
  for (const entry of (rawNodes ?? []) as unknown[]) {
    if (isValidNode(entry)) nodes.push(entry);
    else if (isRetainableRecord(entry)) unknownNodes.push(entry);
  }

  const knownIds = new Set(nodes.map((node) => node.id));
  for (const unknown of unknownNodes) {
    const id = recordId(unknown);
    if (id) knownIds.add(id);
  }

  const edges: CanvasEdge[] = [];
  const unknownEdges: Record<string, unknown>[] = [];
  for (const entry of (rawEdges ?? []) as unknown[]) {
    if (isValidEdgeShape(entry)) {
      if (knownIds.has(entry.from) && knownIds.has(entry.to)) edges.push(entry);
    } else if (isRetainableRecord(entry)) {
      unknownEdges.push(entry);
    }
  }

  return {
    document: { nodes, edges },
    extraFields: record,
    unknownNodes,
    unknownEdges,
  };
}

export function serializeCanvas(decoded: DecodedCanvas): string {
  const versionField =
    decoded.extraFields.version === undefined
      ? { version: CANVAS_VERSION }
      : {};
  return JSON.stringify(
    {
      ...decoded.extraFields,
      ...versionField,
      nodes: [...decoded.document.nodes, ...decoded.unknownNodes],
      edges: [...decoded.document.edges, ...decoded.unknownEdges],
    },
    null,
    2,
  );
}

export function resolveCanvasFileReference(
  workspaceRoot: string,
  canvasPath: string,
  filePath: string,
): string | null {
  if (!filePath) return null;
  const relative = resolvePathWithinWorkspace(
    workspaceRoot,
    dirname(canvasPath),
    filePath,
  );
  if (relative) return relative;
  return isPathWithinWorkspace(workspaceRoot, filePath) ? filePath : null;
}
