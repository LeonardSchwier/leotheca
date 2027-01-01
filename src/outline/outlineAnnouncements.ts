import { signal } from "@preact/signals";

export interface OutlineAnnouncement {
  message: string;
  requestId: number;
}

export const outlineAnnouncement = signal<OutlineAnnouncement | null>(null);

let nextAnnouncementId = 1;

export function announceOutline(message: string): void {
  outlineAnnouncement.value = { message, requestId: nextAnnouncementId++ };
}

export function lineNumberAt(content: string, offset: number): number {
  let line = 1;
  let index = content.indexOf("\n");
  while (index !== -1 && index < offset) {
    line++;
    index = content.indexOf("\n", index + 1);
  }
  return line;
}

export function headingNavigationAnnouncement(
  label: string,
  content: string,
  offset: number,
): string {
  return `Navigated to ${label}, line ${lineNumberAt(content, offset)}.`;
}
