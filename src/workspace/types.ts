export interface FsEntry {
  name: string;
  path: string;
  isDir: boolean;
  mtime?: number;
  size?: number;
}

export type EditorMode = "live" | "source" | "reading";

export type TabKind = "text" | "image" | "canvas" | "ink" | "pdf";

export interface OpenDocument {
  path: string;
  name: string;
  kind: TabKind;
  content: string;
  dirty: boolean;
  saving: boolean;
  saveError: string | null;
  searchQuery?: string;
}

export type OpenTab = OpenDocument;

export type EditorGroupId = "primary" | "secondary";

export type ViewMode = "source" | "split" | "preview";

export interface EditorGroupState {
  id: EditorGroupId;
  tabPaths: string[];
  pinnedPaths: string[];
  activePath: string | null;
  viewMode: ViewMode;
}

export interface EditorLayoutState {
  activeGroupId: EditorGroupId;
  splitEnabled: boolean;
  preferredRatio: number;
  compactVisibleGroupId: EditorGroupId;
  groups: {
    primary: EditorGroupState;
    secondary?: EditorGroupState;
  };
}

const IMAGE_EXTENSIONS = new Set([
  "png",
  "jpg",
  "jpeg",
  "gif",
  "webp",
  "svg",
  "bmp",
  "ico",
]);

export function isImagePath(path: string): boolean {
  const ext = path.split(".").pop()?.toLowerCase();
  return !!ext && IMAGE_EXTENSIONS.has(ext);
}

const TEXT_EXTENSIONS = new Set([
  "md",
  "markdown",
  "txt",
  "text",
  "txt",
  "html",
  "htm",
  "css",
  "js",
  "jsx",
  "ts",
  "tsx",
  "vue",
  "svelte",
  "json",
  "yml",
  "yaml",
  "toml",
  "xml",
  "csv",
  "sh",
  "bash",
  "zsh",
  "fish",
  "bat",
  "ps1",
  "psm1",
  "py",
  "pyw",
  "rb",
  "pl",
  "pm",
  "c",
  "h",
  "cpp",
  "cxx",
  "cc",
  "hpp",
  "hh",
  "java",
  "kt",
  "kts",
  "groovy",
  "scala",
  "go",
  "rs",
  "swift",
  "m",
  "mm",
  "sql",
  "graphql",
  "gql",
  "ini",
  "cfg",
  "conf",
  "env",
  "properties",
  "log",
  "rst",
  "adoc",
  "org",
  "less",
  "sass",
  "scss",
  "sh",
  "bash",
  "zsh",
  "php",
  "erb",
  "eex",
  "heex",
  "leex",
  "vue",
  "svelte",
  "astro",
  "ex",
  "exs",
]);

const KNOWN_DIRECTORY_BASENAMES = new Set([
  "node_modules",
  ".git",
  ".github",
  ".idea",
  ".vscode",
]);

export function isTextFile(path: string, isDir: boolean): boolean {
  if (isDir) return false;
  const base = path.split("/").pop() ?? "";
  const lastDot = base.lastIndexOf(".");
  const ext = lastDot > 0 ? base.slice(lastDot + 1).toLowerCase() : null;
  if (ext !== null) {
    return !!ext && TEXT_EXTENSIONS.has(ext);
  }
  if (KNOWN_DIRECTORY_BASENAMES.has(base.toLowerCase())) return false;
  return true;
}

export function isCanvasPath(path: string): boolean {
  return path.toLowerCase().endsWith(".canvas");
}

export function isInkPath(path: string): boolean {
  return path.toLowerCase().endsWith(".ink");
}

export function isPdfPath(path: string): boolean {
  return path.toLowerCase().endsWith(".pdf");
}

export function classifyWorkspaceResource(path: string): TabKind {
  if (isImagePath(path)) return "image";
  if (isCanvasPath(path)) return "canvas";
  if (isInkPath(path)) return "ink";
  if (isPdfPath(path)) return "pdf";
  return "text";
}
