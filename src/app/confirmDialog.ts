import { signal } from "@preact/signals";
import { t } from "../i18n";

export interface ConfirmRequest {
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel: string;
  danger: boolean;
  resolve: (confirmed: boolean) => void;
}

export const confirmRequest = signal<ConfirmRequest | null>(null);

export function confirmAction(options: {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
}): Promise<boolean> {
  return new Promise((resolve) => {
    confirmRequest.value = {
      title: options.title,
      message: options.message,
      confirmLabel: options.confirmLabel ?? t("common.confirm"),
      cancelLabel: options.cancelLabel ?? t("common.cancel"),
      danger: options.danger ?? false,
      resolve,
    };
  });
}
