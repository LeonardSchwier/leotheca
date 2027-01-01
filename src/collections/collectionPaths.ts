const PATH_OPERATORS = new Set([
  "is",
  "is-under-folder",
  "is-not-under-folder",
]);

function trimSlashes(path: string): string {
  return path.replace(/^\/+/, "").replace(/\/+$/, "");
}

function movedValue(value: string, oldPath: string, newPath: string): string {
  const trimmed = trimSlashes(value);
  const from = trimSlashes(oldPath);
  const lower = trimmed.toLocaleLowerCase();
  const folded = from.toLocaleLowerCase();
  if (lower !== folded && !lower.startsWith(`${folded}/`)) return value;
  const moved = trimSlashes(newPath) + trimmed.slice(from.length);
  return value.replace(trimmed, () => moved);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function movedClause(
  clause: Record<string, unknown>,
  oldPath: string,
  newPath: string,
): Record<string, unknown> {
  const { field, operator, value } = clause;
  if (
    clause.type !== "clause" ||
    !isRecord(field) ||
    field.kind !== "system" ||
    (field.field !== "path" && field.field !== "folder") ||
    typeof operator !== "string" ||
    !PATH_OPERATORS.has(operator) ||
    !isRecord(value) ||
    typeof value.value !== "string"
  )
    return clause;
  const moved = movedValue(value.value, oldPath, newPath);
  return moved === value.value
    ? clause
    : { ...clause, value: { ...value, value: moved } };
}

export function withMovedPaths<T>(
  node: T,
  oldPath: string,
  newPath: string,
): T {
  if (Array.isArray(node)) {
    const items = node.map((item: unknown) =>
      withMovedPaths(item, oldPath, newPath),
    );
    return items.every((item, index) => item === node[index])
      ? node
      : (items as T);
  }
  if (!isRecord(node)) return node;
  const entries = Object.entries(node).map(
    ([key, child]) => [key, withMovedPaths(child, oldPath, newPath)] as const,
  );
  const copy = entries.every(([key, child]) => child === node[key])
    ? node
    : Object.fromEntries(entries);
  return movedClause(copy, oldPath, newPath) as T;
}
