import type { ComponentChildren } from "preact";
import { useCallback, useRef, useState } from "preact/hooks";
import { nextOverlayId, pushOverlay, Icon } from "@leonardschwier/leoforma";
import { t } from "../../i18n";

export function CompactTools({
  children,
}: {
  children: () => ComponentChildren;
}) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDialogElement | null>(null);
  const dismiss = useCallback(() => {
    dialog.current?.close?.();
    setOpen(false);
    trigger.current?.focus();
  }, []);
  const mount = useCallback(
    (sheet: HTMLDialogElement | null) => {
      if (!sheet) return;
      dialog.current = sheet;
      sheet.showModal?.();
      if (!sheet.open) sheet.open = true;
      const pop = pushOverlay({
        id: nextOverlayId("tools"),
        isDismissible: () => true,
        dismiss,
      });
      return () => {
        pop();
        sheet.close?.();
        dialog.current = null;
      };
    },
    [dismiss],
  );
  return (
    <>
      <button
        ref={trigger}
        class="icon-button tools-trigger"
        aria-label={t("home.more")}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
      >
        <svg
          width="22"
          height="22"
          viewBox="0 0 24 24"
          fill="currentColor"
          aria-hidden="true"
        >
          {[5, 12, 19].map((x) => (
            <circle key={x} cx={x} cy="12" r="2" />
          ))}
        </svg>
      </button>
      {open && (
        <dialog
          ref={mount}
          class="compact-tools"
          aria-label={t("home.more")}
          onKeyDown={(event) => {
            event.stopPropagation();
            if (
              (event.ctrlKey || event.metaKey) &&
              ["k", ",", "n", "w"].includes(event.key.toLowerCase())
            )
              event.preventDefault();
          }}
          onCancel={(e) => {
            e.preventDefault();
            dismiss();
          }}
          onClick={(event) => {
            if (event.target === event.currentTarget) dismiss();
          }}
        >
          <div
            class="tools-body"
            onClick={(event) => {
              if ((event.target as Element).closest("button:not(:disabled)")) {
                dismiss();
              }
            }}
          >
            <div class="tools-heading">
              <strong>{t("home.more")}</strong>
              <button class="icon-button" aria-label={t("home.close")}>
                <Icon name="close" size={18} />
              </button>
            </div>
            <div class="tools-actions">{children()}</div>
          </div>
        </dialog>
      )}
    </>
  );
}
