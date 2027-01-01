import type { ScalarStyle } from "../editor/frontmatterEdits";

export type IndexedValueType =
  | "string"
  | "number"
  | "boolean"
  | "date"
  | "datetime"
  | "list"
  | "unsupported";

export type InferredScalar =
  | { type: "boolean"; value: boolean }
  | { type: "number"; value: number }
  | { type: "date"; value: string }
  | { type: "datetime"; value: string }
  | { type: "string"; value: string };

const BOOLEAN_PATTERN = /^(true|false)$/i;
const NUMBER_PATTERN = /^[+-]?(?:\d+|\d*\.\d+)$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const DATETIME_HEAD = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;
const SECONDS_PART = /^:\d{2}/;
const FRACTION_PART = /^\.\d+/;
const ZONE_OFFSET = /^[+-]\d{2}:?\d{2}$/;

function hasDatetimeShape(value: string): boolean {
  const head = DATETIME_HEAD.exec(value);
  if (!head) return false;
  let rest = value.slice(head[0].length);
  if (SECONDS_PART.test(rest)) {
    rest = rest.slice(3);
    const fraction = FRACTION_PART.exec(rest);
    if (fraction) rest = rest.slice(fraction[0].length);
  }
  return rest === "" || rest === "Z" || ZONE_OFFSET.test(rest);
}

function isValidCalendarDate(value: string): boolean {
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

export function inferScalar(value: string, style: ScalarStyle): InferredScalar {
  if (style !== "plain") return { type: "string", value };

  if (BOOLEAN_PATTERN.test(value)) {
    return { type: "boolean", value: value.toLowerCase() === "true" };
  }
  if (NUMBER_PATTERN.test(value)) {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return { type: "number", value: parsed };
  }
  if (DATE_PATTERN.test(value) && isValidCalendarDate(value)) {
    return { type: "date", value };
  }
  if (hasDatetimeShape(value) && !Number.isNaN(Date.parse(value))) {
    return { type: "datetime", value };
  }
  return { type: "string", value };
}
