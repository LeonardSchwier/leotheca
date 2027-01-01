import type { LinkIndex } from "../linking/store";

export interface WorkspaceHealthFinding {
  id: string;
  kind: "orphaned" | "empty";
  notePath: string;
}

export function computeWorkspaceHealthAudit(
  index: LinkIndex,
): WorkspaceHealthFinding[] {
  const findings: WorkspaceHealthFinding[] = [];
  const noteCount = index.noteCount ?? 0;

  const allNotePaths: Set<string> = new Set();
  for (const paths of index.pathsByNoteName.values()) {
    for (const p of paths) allNotePaths.add(p);
  }

  if (noteCount === 0 || allNotePaths.size === 0) return findings;

  const wikiLinksByPath = index.wikiLinksByPath ?? new Map();
  const headingsByPath = index.headingsByPath ?? new Map();
  const tasksByPath = index.tasksByPath ?? new Map();
  const backlinksByPath = index.backlinksByPath ?? new Map();

  for (const notePath of allNotePaths) {
    const hasIncoming = (backlinksByPath.get(notePath) ?? []).length > 0;
    const hasOutgoing = (wikiLinksByPath.get(notePath) ?? []).length > 0;

    if (!hasIncoming && !hasOutgoing) {
      findings.push({ id: `orphan:${notePath}`, kind: "orphaned", notePath });
    }

    const hasHeadings = (headingsByPath.get(notePath) ?? []).length > 0;
    const hasTasks = (tasksByPath.get(notePath) ?? []).length > 0;
    if (!hasHeadings && !hasOutgoing && !hasTasks) {
      findings.push({ id: `empty:${notePath}`, kind: "empty", notePath });
    }
  }

  return findings.sort((a, b) => a.notePath.localeCompare(b.notePath));
}

export interface HealthAuditGroup {
  kind: "orphaned" | "empty";
  label: string;
  count: number;
  notePaths: string[];
}

export function groupHealthAuditFindings(
  findings: WorkspaceHealthFinding[],
): HealthAuditGroup[] {
  const byKind = new Map<string, WorkspaceHealthFinding[]>();
  for (const f of findings) {
    const list = byKind.get(f.kind) ?? [];
    list.push(f);
    byKind.set(f.kind, list);
  }

  const groups: HealthAuditGroup[] = [];
  const kindOrder: Array<{ kind: "orphaned" | "empty"; label: string }> = [
    { kind: "orphaned", label: "Orphaned notes" },
    { kind: "empty", label: "Appears empty" },
  ];

  for (const { kind, label } of kindOrder) {
    const list = byKind.get(kind);
    if (!list || list.length === 0) continue;
    const notePaths = list
      .map((f) => f.notePath)
      .sort((a, b) => a.localeCompare(b));
    groups.push({
      kind,
      label,
      count: list.length,
      notePaths,
    });
  }

  return groups;
}
