import { readTextFile } from "../workspace/tauriBridge";
import { isPathWithinWorkspace, resolvePath } from "../workspace/paths";

const CUSTOM_CSS_STYLE_ID = "leotheca-custom-css";

export async function applyCustomCss(
  workspacePath: string,
  customCssPath: string,
): Promise<boolean> {
  const absolutePath = resolvePath(customCssPath, workspacePath);
  if (!isPathWithinWorkspace(absolutePath, workspacePath)) {
    return false;
  }

  const fullPath = absolutePath;

  let css: string;
  try {
    css = await readTextFile(fullPath);
  } catch {
    return false;
  }

  if (!css.trim()) {
    return false;
  }

  const existing = document.getElementById(CUSTOM_CSS_STYLE_ID);
  if (existing) {
    existing.remove();
  }

  const style = document.createElement("style");
  style.id = CUSTOM_CSS_STYLE_ID;
  style.textContent = css;
  document.head.appendChild(style);

  return true;
}

export function removeCustomCss(): void {
  const existing = document.getElementById(CUSTOM_CSS_STYLE_ID);
  if (existing) {
    existing.remove();
  }
}
