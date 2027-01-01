import { Capacitor } from "@capacitor/core";
import { t } from "../i18n";
import { consumeTrustedLaunch } from "../workspace/tauriBridge";
import { confirmAction, confirmRequest } from "./confirmDialog";

const PREVIEW_LENGTH = 200;

export function automationPreview(text: string): string {
  return text.length > PREVIEW_LENGTH
    ? `${text.slice(0, PREVIEW_LENGTH)}...`
    : text;
}

export async function isTrustedLaunch(url: string): Promise<boolean> {
  return Capacitor.isNativePlatform() && (await consumeTrustedLaunch(url));
}

export async function confirmOutsideLink(message: string): Promise<boolean> {
  if (confirmRequest.value) return false;
  return confirmAction({
    title: t("automation.confirmTitle"),
    message,
    confirmLabel: t("automation.allow"),
  });
}
