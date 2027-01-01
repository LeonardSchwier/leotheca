export type SplitAuthority = "source" | "preview";

export type SplitAuthorityEvent =
  "source-cursor" | "preview-interaction" | "note-changed";

export function nextSplitAuthority(event: SplitAuthorityEvent): SplitAuthority {
  return event === "preview-interaction" ? "preview" : "source";
}
