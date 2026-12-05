const SCHEME = "leotheca:";

export type AutomationCommand =
  | { kind: "read-current-note" }
  | { kind: "open-favorites" }
  | { kind: "open-note"; path: string }
  | { kind: "new-note"; content: string }
  | {
      kind: "capture";
      text: string;
      title?: string;
      url?: string;
      mode?: "append" | "new" | "date";
      profile?: string;
      open?: boolean;
    }
  | {
      kind: "insert-heading";
      path: string;
      heading: string;
      content: string;
      position?: "prepend" | "append";
      exactLevel?: number;
    };

export function parseAutomationUrl(url: string): AutomationCommand | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== SCHEME) return null;
  switch (parsed.hostname) {
    case "read-current-note":
      return { kind: "read-current-note" };
    case "new-note":
      return {
        kind: "new-note",
        content: parsed.searchParams.get("content") ?? "",
      };
    case "open-favorites":
      return { kind: "open-favorites" };
    case "open-note": {
      const path = parsed.searchParams.get("path");
      if (!path) return null;
      const MAX_OPEN_NOTE_PATH_LENGTH = 4096;
      if (path.length > MAX_OPEN_NOTE_PATH_LENGTH) {
        console.warn(
          `open-note: path length ${path.length} exceeds ${MAX_OPEN_NOTE_PATH_LENGTH}, rejecting`,
        );
        return null;
      }
      return { kind: "open-note", path };
    }
    case "capture": {
      const text =
        parsed.searchParams.get("text") ??
        parsed.searchParams.get("content") ??
        "";
      const title = parsed.searchParams.get("title");
      const url = parsed.searchParams.get("url");
      const mode = parsed.searchParams.get("mode") as
        "append" | "new" | "date" | null;
      const profile = parsed.searchParams.get("profile");
      const open = parsed.searchParams.get("open") === "true";

      const payloadSize = new TextEncoder().encode(
        text + (title ?? "") + (url ?? ""),
      ).length;
      const MAX_CAPTURE_PAYLOAD_SIZE = 32 * 1024;
      if (payloadSize > MAX_CAPTURE_PAYLOAD_SIZE) {
        console.warn(
          `F05: Capture payload size (${payloadSize}) exceeds 32 KiB limit`,
        );
        return null;
      }

      return {
        kind: "capture",
        text,
        ...(title && { title }),
        ...(url && { url }),
        ...(mode && { mode }),
        ...(profile && { profile }),
        ...(open && { open }),
      };
    }
    case "insert-heading": {
      const path = parsed.searchParams.get("path");
      const heading = parsed.searchParams.get("heading");
      const content = parsed.searchParams.get("content");
      if (!path || !heading || !content) return null;

      const MAX_PATH_LENGTH = 4096;
      if (path.length > MAX_PATH_LENGTH) return null;

      const position = parsed.searchParams.get("position");
      if (
        position !== null &&
        position !== "prepend" &&
        position !== "append"
      ) {
        return null;
      }

      const exactLevelRaw = parsed.searchParams.get("exactLevel");
      let exactLevel: number | undefined;
      if (exactLevelRaw !== null) {
        const n = Number(exactLevelRaw);
        if (!Number.isInteger(n) || n < 1 || n > 6) return null;
        exactLevel = n;
      }

      const payloadBytes = new TextEncoder().encode(content).length;
      if (payloadBytes > 32 * 1024) return null;

      return {
        kind: "insert-heading",
        path,
        heading,
        content,
        ...(position && { position }),
        ...(exactLevel !== undefined && { exactLevel }),
      };
    }
    default:
      return null;
  }
}
