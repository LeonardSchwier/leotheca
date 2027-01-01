import type {
  QueryClauseV1,
  QueryGroupV1,
  SmartCollectionV1,
} from "./collectionTypes";

export type FilterScope = "all" | "this";

export interface FilterRow {
  clause: QueryClauseV1;
  scope: FilterScope;
}

export interface FilterRowsState {
  all: QueryClauseV1[];
  thisView: QueryClauseV1[];
}

export function extractAllViewClauses(query: QueryGroupV1): QueryClauseV1[] {
  return query.children.filter(
    (child): child is QueryClauseV1 => child.type === "clause",
  );
}

export function addFilterRow(
  collection: SmartCollectionV1,
  clause: QueryClauseV1,
  scope: FilterScope,
): SmartCollectionV1 {
  if (scope === "all") {
    const root = collection.query;
    if (root.type !== "group") return collection;
    return {
      ...collection,
      query: { ...root, children: [...root.children, clause] },
    };
  }

  const view = collection.view;
  const existingFilters: QueryClauseV1[] =
    "filters" in view &&
    Array.isArray((view as { filters?: QueryClauseV1[] }).filters)
      ? (view as { filters: QueryClauseV1[] }).filters
      : [];
  const nextView = { ...view, filters: [...existingFilters, clause] };
  return { ...collection, view: nextView };
}

export function removeFilterRow(
  collection: SmartCollectionV1,
  scope: FilterScope,
  index: number,
): SmartCollectionV1 {
  if (scope === "all") {
    const root = collection.query;
    if (root.type !== "group") return collection;
    const clauses = extractAllViewClauses(root);
    if (index < 0 || index >= clauses.length) return collection;
    let clauseCount = 0;
    const newChildren = root.children.filter((child) => {
      if (child.type !== "clause") return true;
      if (clauseCount === index) {
        clauseCount++;
        return false;
      }
      clauseCount++;
      return true;
    });
    return { ...collection, query: { ...root, children: newChildren } };
  }

  const view = collection.view;
  const existingFilters: QueryClauseV1[] =
    "filters" in view &&
    Array.isArray((view as { filters?: QueryClauseV1[] }).filters)
      ? (view as { filters: QueryClauseV1[] }).filters
      : [];
  if (index < 0 || index >= existingFilters.length) return collection;
  const nextFilters = existingFilters.filter((_, i) => i !== index);
  return { ...collection, view: { ...view, filters: nextFilters } };
}

export function reorderFilterRow(
  collection: SmartCollectionV1,
  scope: FilterScope,
  fromIndex: number,
  toIndex: number,
): SmartCollectionV1 {
  if (scope === "all") {
    const root = collection.query;
    if (root.type !== "group") return collection;
    const clauseIndices = root.children
      .map((child, i) => (child.type === "clause" ? i : -1))
      .filter((i) => i >= 0);
    if (fromIndex < 0 || fromIndex >= clauseIndices.length) return collection;
    if (toIndex < 0 || toIndex >= clauseIndices.length) return collection;

    const children = root.children.slice();
    const [moved] = children.splice(clauseIndices[fromIndex], 1);
    const remainingIndices = children
      .map((child, i) => (child.type === "clause" ? i : -1))
      .filter((i) => i >= 0);
    const targetPos =
      toIndex < fromIndex
        ? remainingIndices[toIndex]
        : remainingIndices[toIndex - 1] + 1;
    children.splice(targetPos, 0, moved);
    return { ...collection, query: { ...root, children } };
  }

  const view = collection.view;
  const existingFilters: QueryClauseV1[] =
    "filters" in view &&
    Array.isArray((view as { filters?: QueryClauseV1[] }).filters)
      ? (view as { filters: QueryClauseV1[] }).filters
      : [];
  if (fromIndex < 0 || fromIndex >= existingFilters.length) return collection;
  if (toIndex < 0 || toIndex >= existingFilters.length) return collection;
  const next = existingFilters.slice();
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return { ...collection, view: { ...view, filters: next } };
}

export function moveFilterRowScope(
  collection: SmartCollectionV1,
  fromScope: FilterScope,
  index: number,
  toScope: FilterScope,
): SmartCollectionV1 {
  if (fromScope === toScope) return collection;

  let clause: QueryClauseV1;
  if (fromScope === "all") {
    const clauses = extractAllViewClauses(collection.query as QueryGroupV1);
    clause = clauses[index];
    if (!clause) return collection;
  } else {
    const view = collection.view;
    const filters: QueryClauseV1[] =
      "filters" in view &&
      Array.isArray((view as { filters?: QueryClauseV1[] }).filters)
        ? (view as { filters: QueryClauseV1[] }).filters
        : [];
    clause = filters[index];
    if (!clause) return collection;
  }

  const removed = removeFilterRow(collection, fromScope, index);
  return addFilterRow(removed, clause, toScope);
}

export function getFilterRowsState(
  collection: SmartCollectionV1,
): FilterRowsState {
  const root = collection.query;
  const all = root.type === "group" ? extractAllViewClauses(root) : [];

  const view = collection.view;
  const thisView: QueryClauseV1[] =
    "filters" in view &&
    Array.isArray((view as { filters?: QueryClauseV1[] }).filters)
      ? (view as { filters: QueryClauseV1[] }).filters
      : [];

  return { all, thisView };
}

export function validateFilterRows(state: FilterRowsState): string[] {
  const errors: string[] = [];
  const seen = new Set<string>();

  const check = (clauses: QueryClauseV1[], scope: string) => {
    for (const clause of clauses) {
      const key = `${clause.field.kind}:${clause.field.kind === "system" ? clause.field.field : clause.field.key}:${clause.operator}`;
      if (seen.has(key)) {
        errors.push(`Duplicate filter in ${scope} scope: ${key}`);
      }
      seen.add(key);
    }
  };

  check(state.all, "All views");
  check(state.thisView, "This view");
  return errors;
}
