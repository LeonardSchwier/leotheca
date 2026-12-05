import { useCallback, useEffect, useRef, useState } from "preact/hooks";
import { memo } from "preact/compat";
import {
  HIGHLIGHT_COLOR_CHOICES,
  highlightColorEmoji,
  insertHighlightColor,
} from "../editor/highlightColors";

export interface HighlightPickerOnSelect {
  insert: (text: string, caretOffset: number) => void;
}

export function HighlightColorPicker({
  insert,
  onClose,
}: HighlightPickerOnSelect & { onClose: () => void }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node))
        setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const onPlainSelect = useCallback(() => {
    const { text, caretOffset } = insertHighlightColor("", undefined);
    insert(text, caretOffset);
    onClose();
  }, [insert, onClose]);

  const onColorSelect = useCallback(
    (color: string) => {
      const { text, caretOffset } = insertHighlightColor("", color);
      insert(text, caretOffset);
      onClose();
    },
    [insert, onClose],
  );

  const onColorSelectRef = useRef(onColorSelect);
  onColorSelectRef.current = onColorSelect;

  const colorHandlers = useRef<Record<string, () => void>>({});
  for (const choice of HIGHLIGHT_COLOR_CHOICES) {
    if (!colorHandlers.current[choice.color]) {
      colorHandlers.current[choice.color] = () =>
        onColorSelectRef.current(choice.color);
    }
  }

  return (
    <div class="highlight-picker" ref={rootRef}>
      <button
        class={`icon-button ${open ? "active" : ""}`}
        aria-label="Highlight color"
        aria-haspopup="menu"
        aria-expanded={open}
        title="Highlight color"
        onClick={() => setOpen((value: boolean) => !value)}
      >
        <HighlightSwatchIcon />
      </button>
      {open && (
        <div
          class="highlight-picker-menu"
          role="menu"
          aria-label="Highlight color"
        >
          <HighlightSwatch
            label="Plain"
            className="lt-highlight-color-plain"
            onClick={onPlainSelect}
          />
          {HIGHLIGHT_COLOR_CHOICES.map((choice) => (
            <HighlightSwatch
              key={choice.color}
              label={choice.label}
              className={`lt-highlight-color-${choice.color}`}
              onClick={colorHandlers.current[choice.color]}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export function HighlightSwatchComponent({
  label,
  className,
  onClick,
}: {
  label: string;
  className: string;
  onClick: () => void;
}) {
  return (
    <button
      class={`highlight-picker-swatch ${className}`}
      role="menuitem"
      title={label}
      aria-label={`Highlight: ${label}`}
      onClick={onClick}
    >
      <span class="highlight-picker-swatch-dot" aria-hidden="true" />
      <span class="highlight-picker-swatch-label">{label}</span>
    </button>
  );
}

export const HighlightSwatch = memo(HighlightSwatchComponent);

function HighlightSwatchIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
    >
      <rect
        x="2"
        y="6"
        width="12"
        height="5"
        rx="1"
        class="lt-highlight-color-orange"
        fill="currentColor"
        fillOpacity="0.25"
      />
      <path
        d="M4 12 L7 4 M10 12 L13 4"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

export { highlightColorEmoji };
