import type { MessageKey } from "../i18n/en";

export type Platform =
  "windows" | "macos" | "linux" | "ios" | "android" | "other";

export interface MarkdownAssociation {
  ext: string;
  description: string;
  mimeType: string;
  role: string;
}

export interface OpenWithStep {
  target: string;
  summary: string;
  // Catalog keys of the same two texts. The English strings above stay for
  // the Rust mirror and the tests; the Settings panel renders the keys.
  targetKey: MessageKey;
  summaryKey: MessageKey;
}

export interface DefaultHandlerContract {
  platform: Platform;
  association: MarkdownAssociation;
  openWithTarget: string;
  steps: OpenWithStep[];
  isSettable: boolean;
}

export const MARKDOWN_ASSOCIATION: MarkdownAssociation = {
  ext: "md",
  description: "Markdown Document",
  mimeType: "text/markdown",
  role: "Editor",
};

export function detectPlatform(platformOrUa: string): Platform {
  const lower = platformOrUa.toLowerCase();
  if (lower.includes("win")) return "windows";
  if (
    lower.includes("macos") ||
    lower.includes("darwin") ||
    lower.includes("macintosh") ||
    lower.includes("mac os") ||
    lower.includes("iphone") ||
    lower.includes("ipad") ||
    lower.includes("ipod") ||
    lower.includes("ios")
  ) {
    return "macos";
  }
  if (lower.includes("android")) return "android";
  if (
    lower.includes("linux") ||
    lower.includes("x11") ||
    lower.includes("gtk")
  ) {
    return "linux";
  }
  return "other";
}

export function defaultHandlerForPlatform(
  platform: Platform,
): DefaultHandlerContract {
  switch (platform) {
    case "windows":
      return {
        platform,
        association: MARKDOWN_ASSOCIATION,
        openWithTarget: "Settings > Apps > Choose default apps by file type",
        steps: [
          {
            targetKey: "openWith.windows.0.target",
            summaryKey: "openWith.windows.0.summary",
            target: "Settings > Apps > Choose default apps by file type",
            summary:
              "Find the `.md` row, click it, and select Leotheca as the handler.",
          },
          {
            targetKey: "openWith.windows.1.target",
            summaryKey: "openWith.windows.1.summary",
            target: "Any .md file in File Explorer",
            summary:
              "Right-click → Open with → Choose another app → Leotheca → check " +
              '"Always use this app to open .md files".',
          },
        ],
        isSettable: true,
      };
    case "macos":
      return {
        platform,
        association: MARKDOWN_ASSOCIATION,
        openWithTarget: "Any .md file in Finder",
        steps: [
          {
            targetKey: "openWith.macos.0.target",
            summaryKey: "openWith.macos.0.summary",
            target: "Any .md file in Finder",
            summary:
              "Right-click → Get Info → Open with → choose Leotheca → click " +
              '"Change All…".',
          },
          {
            targetKey: "openWith.macos.1.target",
            summaryKey: "openWith.macos.1.summary",
            target: "Leotheca in Finder (Applications)",
            summary:
              "Confirm Leotheca is the selected handler and restart Leotheca if " +
              "the change does not take effect immediately.",
          },
        ],
        isSettable: true,
      };
    case "linux":
      return {
        platform,
        association: MARKDOWN_ASSOCIATION,
        openWithTarget: "File manager (GNOME Files / Nautilus)",
        steps: [
          {
            targetKey: "openWith.linux.0.target",
            summaryKey: "openWith.linux.0.summary",
            target: "File manager (GNOME Files / Nautilus)",
            summary:
              "Right-click a `.md` file → Open With → Leotheca → tick " +
              '"Use as default for "markdown document" files".',
          },
          {
            targetKey: "openWith.linux.1.target",
            summaryKey: "openWith.linux.1.summary",
            target: "KDE Dolphin",
            summary:
              "Right-click a `.md` file → Properties → Open With → Leotheca → " +
              '"Set as Default".',
          },
          {
            targetKey: "openWith.linux.2.target",
            summaryKey: "openWith.linux.2.summary",
            target: "xdg-mime (terminal)",
            summary: "Run `xdg-mime default <leotheca>.desktop text/markdown`.",
          },
        ],
        isSettable: true,
      };
    case "ios":
      return {
        platform,
        association: MARKDOWN_ASSOCIATION,
        openWithTarget: "Files app",
        steps: [
          {
            targetKey: "openWith.ios.0.target",
            summaryKey: "openWith.ios.0.summary",
            target: "Files app",
            summary:
              "Tap a `.md` file → Share → Open in Leotheca. iOS has no per-file-" +
              "type default handler; it always shows the share sheet.",
          },
        ],
        isSettable: false,
      };
    case "android":
      return {
        platform,
        association: MARKDOWN_ASSOCIATION,
        openWithTarget: "File manager",
        steps: [
          {
            targetKey: "openWith.android.0.target",
            summaryKey: "openWith.android.0.summary",
            target: "File manager",
            summary:
              "Tap a `.md` file → Open with → Leotheca → tap " + '"Always".',
          },
        ],
        isSettable: false,
      };
    default:
      return {
        platform,
        association: MARKDOWN_ASSOCIATION,
        openWithTarget: "OS file manager",
        steps: [
          {
            targetKey: "openWith.other.0.target",
            summaryKey: "openWith.other.0.summary",
            target: "OS file manager",
            summary:
              "Find the `.md` file's context menu or the OS " +
              '"Open with" / default-apps settings and select Leotheca.',
          },
        ],
        isSettable: false,
      };
  }
}

export function currentDefaultHandlerContract(): DefaultHandlerContract {
  let raw: string;
  try {
    const { Capacitor } = require("@capacitor/core") as {
      Capacitor: { getPlatform(): string };
    };
    raw = Capacitor.getPlatform();
  } catch {
    raw = typeof navigator !== "undefined" ? navigator.userAgent : "";
  }
  return defaultHandlerForPlatform(detectPlatform(raw));
}
