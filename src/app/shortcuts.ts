import type { MessageKey } from "../i18n/en";

export interface KeyboardShortcut {
  keys: string;
  descriptionKey: MessageKey;
}

export const KEYBOARD_SHORTCUTS: KeyboardShortcut[] = [
  { keys: "Ctrl+N", descriptionKey: "shortcut.newNote" },
  { keys: "Ctrl+K", descriptionKey: "shortcut.commandPalette" },
  { keys: "Ctrl+W", descriptionKey: "shortcut.closeTab" },
  { keys: "Ctrl+Tab", descriptionKey: "shortcut.nextTab" },
  { keys: "Ctrl+Shift+Tab", descriptionKey: "shortcut.previousTab" },
  { keys: "Ctrl+S", descriptionKey: "shortcut.save" },
  { keys: "Ctrl+Shift+C", descriptionKey: "shortcut.quickCapture" },
  { keys: "Ctrl+Plus / Ctrl+Minus", descriptionKey: "shortcut.zoom" },
  { keys: "Ctrl+0", descriptionKey: "shortcut.resetZoom" },
  { keys: "Ctrl+,", descriptionKey: "shortcut.openSettings" },
];
