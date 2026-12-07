export interface DecodedField<T> {
  value: T;
  corrupt: boolean;
}

function missingOrPresent<T>(
  raw: unknown,
  fallback: T,
  isValid: (raw: unknown) => raw is T,
): DecodedField<T> {
  if (raw === undefined) return { value: fallback, corrupt: false };
  if (isValid(raw)) return { value: raw, corrupt: false };
  return { value: fallback, corrupt: true };
}

export function decodeString(
  raw: unknown,
  fallback: string,
): DecodedField<string> {
  return missingOrPresent(
    raw,
    fallback,
    (v): v is string => typeof v === "string",
  );
}

export function decodeNullableString(
  raw: unknown,
  fallback: string | null,
): DecodedField<string | null> {
  return missingOrPresent(
    raw,
    fallback,
    (v): v is string | null => v === null || typeof v === "string",
  );
}

export function decodeBoolean(
  raw: unknown,
  fallback: boolean,
): DecodedField<boolean> {
  return missingOrPresent(
    raw,
    fallback,
    (v): v is boolean => typeof v === "boolean",
  );
}

export function decodeNumberInRange(
  raw: unknown,
  min: number,
  max: number,
  fallback: number,
): DecodedField<number> {
  return missingOrPresent(
    raw,
    fallback,
    (v): v is number =>
      typeof v === "number" && Number.isFinite(v) && v >= min && v <= max,
  );
}

export function decodeEnum<T extends string>(
  raw: unknown,
  allowed: readonly T[],
  fallback: T,
): DecodedField<T> {
  return missingOrPresent(
    raw,
    fallback,
    (v): v is T =>
      typeof v === "string" && (allowed as readonly string[]).includes(v),
  );
}

export function decodeStringArray(
  raw: unknown,
  fallback: string[],
): DecodedField<string[]> {
  return missingOrPresent(
    raw,
    fallback,
    (v): v is string[] =>
      Array.isArray(v) && v.every((item) => typeof item === "string"),
  );
}

export function decodeRelativeFolder(
  raw: unknown,
  fallback: string,
): DecodedField<string> {
  return missingOrPresent(raw, fallback, (v): v is string => {
    if (typeof v !== "string") return false;
    if (v === "") return true;
    const forward = v.replace(/\\/g, "/");
    if (forward.startsWith("/") || /^[A-Za-z]:\//.test(forward)) return false;
    return !forward.split("/").some((segment) => segment === "..");
  });
}

export function decodeArrayDroppingInvalidEntries<T>(
  raw: unknown,
  fallback: T[],
  isValidEntry: (entry: unknown) => entry is T,
): DecodedField<T[]> {
  if (raw === undefined) return { value: fallback, corrupt: false };
  if (!Array.isArray(raw)) return { value: fallback, corrupt: true };
  const kept = raw.filter(isValidEntry);
  return { value: kept, corrupt: kept.length !== raw.length };
}

export function anyCorrupt(...fields: Array<{ corrupt: boolean }>): boolean {
  return fields.some((field) => field.corrupt);
}
