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
            target: "Settings > Apps > Choose default apps by file type",
            summary:
              "Find the `.md` row, click it, and select Leotheca as the handler.",
          },
          {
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
            target: "Any .md file in Finder",
            summary:
              "Right-click → Get Info → Open with → choose Leotheca → click " +
              '"Change All…".',
          },
          {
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
            target: "File manager (GNOME Files / Nautilus)",
            summary:
              "Right-click a `.md` file → Open With → Leotheca → tick " +
              '"Use as default for "markdown document" files".',
          },
          {
            target: "KDE Dolphin",
            summary:
              "Right-click a `.md` file → Properties → Open With → Leotheca → " +
              '"Set as Default".',
          },
          {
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
