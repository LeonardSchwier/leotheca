export const MAX_QUERY_DEPTH = 3;
export const MAX_QUERY_CLAUSES = 100;

export type SystemFieldName =
  "name" | "path" | "folder" | "tag" | "modified" | "hasFrontmatter";

export const SYSTEM_FIELD_NAMES: readonly SystemFieldName[] = [
  "name",
  "path",
  "folder",
  "tag",
  "modified",
  "hasFrontmatter",
];

export type QueryFieldV1 =
  | { kind: "system"; field: SystemFieldName }
  | { kind: "property"; key: string };

export const QUERY_OPERATORS = [
  "is",
  "is-not",
  "contains",
  "does-not-contain",
  "starts-with",
  "ends-with",
  "exists",
  "does-not-exist",
  "equals",
  "does-not-equal",
  "greater-than",
  "greater-than-or-equal",
  "less-than",
  "less-than-or-equal",
  "is-true",
  "is-false",
  "before",
  "on-or-before",
  "after",
  "on-or-after",
  "contains-item",
  "contains-all-items",
  "contains-any-item",
  "contains-no-item",
  "is-empty",
  "is-not-empty",
  "is-under-folder",
  "is-not-under-folder",
  "contains-segment",
] as const;

export type QueryOperatorV1 = (typeof QUERY_OPERATORS)[number];

export const NO_VALUE_QUERY_OPERATORS: ReadonlySet<QueryOperatorV1> = new Set([
  "exists",
  "does-not-exist",
  "is-true",
  "is-false",
  "is-empty",
  "is-not-empty",
]);

export type QueryValueV1 =
  | { type: "string"; value: string }
  | { type: "number"; value: number }
  | { type: "boolean"; value: boolean }
  | { type: "date"; value: string }
  | { type: "datetime"; value: string }
  | { type: "string-list"; value: string[] }
  | { type: "path"; value: string };

export interface QueryClauseV1 {
  type: "clause";
  field: QueryFieldV1;
  operator: QueryOperatorV1;
  value?: QueryValueV1;
}

export interface QueryGroupV1 {
  type: "group";
  operator: "and" | "or";
  children: QueryNodeV1[];
}

export type QueryNodeV1 = QueryGroupV1 | QueryClauseV1;

export const OPERATOR_GROUPS: Record<string, readonly QueryOperatorV1[]> = {
  string: [
    "is",
    "is-not",
    "contains",
    "does-not-contain",
    "starts-with",
    "ends-with",
    "exists",
    "does-not-exist",
  ],
  number: [
    "equals",
    "does-not-equal",
    "greater-than",
    "greater-than-or-equal",
    "less-than",
    "less-than-or-equal",
    "exists",
    "does-not-exist",
  ],
  boolean: ["is-true", "is-false", "exists", "does-not-exist"],
  date: [
    "is",
    "before",
    "on-or-before",
    "after",
    "on-or-after",
    "exists",
    "does-not-exist",
  ],
  list: [
    "contains-item",
    "contains-all-items",
    "contains-any-item",
    "contains-no-item",
    "is-empty",
    "is-not-empty",
    "exists",
    "does-not-exist",
  ],
  path: [
    "is",
    "is-under-folder",
    "is-not-under-folder",
    "contains-segment",
    "exists",
    "does-not-exist",
  ],
} as const;

export const SYSTEM_FIELD_OPERATOR_FAMILIES: Record<
  SystemFieldName,
  keyof typeof OPERATOR_GROUPS
> = {
  name: "string",
  path: "path",
  folder: "path",
  tag: "list",
  modified: "date",
  hasFrontmatter: "boolean",
};

export type CollectionViewV1 =
  | {
      mode: "list";
      groupBy?: string;
      groupOrder?: string[];
      filters?: QueryClauseV1[];
    }
  | {
      mode: "table";
      columns?: string[];
      groupBy?: string;
      groupOrder?: string[];
      filters?: QueryClauseV1[];
    }
  | {
      mode: "card";
      fields?: string[];
      groupBy?: string;
      groupOrder?: string[];
      filters?: QueryClauseV1[];
    }
  | {
      mode: "kanban";
      groupBy: string;
      groupOrder?: string[];
      filters?: QueryClauseV1[];
    };

export type SortFieldV1 =
  | { kind: "system"; field: "name" | "path" | "folder" | "modified" }
  | { kind: "property"; key: string };

export interface CollectionSortV1 {
  field: SortFieldV1;
  direction: "asc" | "desc";
  missing: "first" | "last";
}

export interface SmartCollectionV1 {
  id: string;
  name: string;
  description?: string;
  query: QueryNodeV1;
  view: CollectionViewV1;
  sort: CollectionSortV1[];
  createdAt: string;
  updatedAt: string;
  unknown?: Record<string, unknown>;
}

export interface CollectionsFileV1 {
  version: 1;
  collections: SmartCollectionV1[];
  order: string[];
  unknown?: Record<string, unknown>;
}

export function emptyCollectionsFile(): CollectionsFileV1 {
  return { version: 1, collections: [], order: [] };
}

export function emptyQueryGroup(): QueryGroupV1 {
  return { type: "group", operator: "and", children: [] };
}
