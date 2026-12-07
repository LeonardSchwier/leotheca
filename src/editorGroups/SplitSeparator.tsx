import { useCallback, useEffect, useRef } from "preact/hooks";

const STEP = 0.02;
const BIG_STEP = 0.1;
const MIN_RATIO = 0.3;
const MAX_RATIO = 0.7;

interface SplitSeparatorProps {
  ratio: number;
  containerRef: { current: HTMLElement | null };
  onChange: (ratio: number) => void;
  onReset: () => void;
}

export function SplitSeparator({
  ratio,
  containerRef,
  onChange,
  onReset,
}: SplitSeparatorProps) {
  const dragging = useRef(false);

  const ratioFromClientX = useCallback(
    (clientX: number) => {
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect || rect.width === 0) return null;
      const raw = (clientX - rect.left) / rect.width;
      return Math.max(MIN_RATIO, Math.min(MAX_RATIO, raw));
    },
    [containerRef],
  );

  useEffect(() => {
    function onPointerMove(event: PointerEvent) {
      if (!dragging.current) return;
      const next = ratioFromClientX(event.clientX);
      if (next !== null) onChange(next);
    }
    function onPointerUp() {
      dragging.current = false;
    }
    function onPointerCancel() {
      dragging.current = false;
    }
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerCancel);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerCancel);
    };
  }, [ratioFromClientX, onChange]);

  return (
    <div
      class="split-separator"
      role="separator"
      aria-orientation="vertical"
      aria-label="Resize editor groups"
      aria-valuenow={Math.round(ratio * 100)}
      aria-valuemin={Math.round(MIN_RATIO * 100)}
      aria-valuemax={Math.round(MAX_RATIO * 100)}
      tabIndex={0}
      onPointerDown={(event) => {
        dragging.current = true;
        event.preventDefault();
      }}
      onDblClick={onReset}
      onKeyDown={(event) => {
        if (event.key === "ArrowLeft") {
          onChange(
            Math.max(MIN_RATIO, ratio - (event.shiftKey ? BIG_STEP : STEP)),
          );
          event.preventDefault();
        } else if (event.key === "ArrowRight") {
          onChange(
            Math.min(MAX_RATIO, ratio + (event.shiftKey ? BIG_STEP : STEP)),
          );
          event.preventDefault();
        } else if (event.key === "Home") {
          onChange(MIN_RATIO);
          event.preventDefault();
        } else if (event.key === "End") {
          onChange(MAX_RATIO);
          event.preventDefault();
        } else if (event.key === "Enter" || event.key === " ") {
          onReset();
          event.preventDefault();
        }
      }}
    />
  );
}
