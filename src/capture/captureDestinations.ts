export const DATE_TOKENS = [
  "{{date:YYYY-MM-DD}}",
  "{{date:YYYY-MM}}",
  "{{date:YYYY}}",
] as const;

export type DateToken = (typeof DATE_TOKENS)[number];

export interface ResolvedDatePattern {
  path: string;
  dateUsed: Date;
}

export function validateDatePattern(pattern: string): boolean {
  const tokenRegex = /\{{\w+:.*?\}\}/g;
  const matches = pattern.match(tokenRegex) || [];

  return matches.every((token) => DATE_TOKENS.includes(token as DateToken));
}

export function resolveDatePattern(
  pattern: string,
  date: Date = new Date(),
): ResolvedDatePattern {
  let resolvedPath = pattern;

  const year = date.getFullYear().toString();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  resolvedPath = resolvedPath.replace(
    /\{{\s*date:YYYY-MM-DD\s*\}\}/g,
    `${year}-${month}-${day}`,
  );
  resolvedPath = resolvedPath.replace(
    /\{{\s*date:YYYY-MM\s*\}\}/g,
    `${year}-${month}`,
  );
  resolvedPath = resolvedPath.replace(/\{{\s*date:YYYY\s*\}\}/g, year);

  return {
    path: resolvedPath,
    dateUsed: date,
  };
}

export function hasDateTokens(pattern: string): boolean {
  return DATE_TOKENS.some((token) => pattern.includes(token));
}

export type DestinationMode = "append" | "new" | "date";

export function isValidDestinationMode(mode: string): mode is DestinationMode {
  return ["append", "new", "date"].includes(mode);
}

export type CaptureTargetKind = "inbox" | "daily" | "bookmarked" | "specific";

export interface CaptureTargetOption {
  kind: CaptureTargetKind;
  label: string;
  path?: string;
  bookmarkId?: string;
}

export function buildCaptureTargetOptions(
  workspaceSettings: {
    captureInboxNote: string;
    captureDatePattern: string;
  },
  bookmarkedNotes: Array<{ id: string; label: string; path: string }>,
  workspaceRoot?: string,
): CaptureTargetOption[] {
  const inboxNote = workspaceSettings.captureInboxNote || "Inbox.md";
  const options: CaptureTargetOption[] = [
    {
      kind: "inbox",
      label: `Inbox: ${inboxNote}`,
      ...(workspaceRoot ? { path: `${workspaceRoot}/${inboxNote}` } : {}),
    },
    {
      kind: "daily",
      label: "Today's daily note",
    },
  ];
  for (const note of bookmarkedNotes) {
    options.push({
      kind: "bookmarked",
      label: note.label,
      path: note.path,
      bookmarkId: note.id,
    });
  }
  return options;
}

export function resolveCaptureTargetPath(
  option: CaptureTargetOption,
  workspaceRoot: string | undefined,
  date: Date = new Date(),
): string | null {
  if (!workspaceRoot) return null;
  switch (option.kind) {
    case "inbox":
      return (
        option.path ??
        `${workspaceRoot}/${option.label.replace(/^Inbox: /, "") || "Inbox.md"}`
      );
    case "daily":
      return (
        option.path ??
        resolveDatePattern("Daily/{{date:YYYY-MM-DD}}.md", date).path
      );
    case "bookmarked":
    case "specific":
      return option.path && option.path.trim() !== "" ? option.path : null;
  }
}
