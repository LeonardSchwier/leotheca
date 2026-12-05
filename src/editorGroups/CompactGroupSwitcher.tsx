import type { EditorGroupId } from "../workspace/types";

interface CompactGroupSwitcherProps {
  visibleGroupId: EditorGroupId;
  primaryActiveName: string | null;
  secondaryActiveName: string | null;
  onSelect: (groupId: EditorGroupId) => void;
}

export function CompactGroupSwitcher({
  visibleGroupId,
  primaryActiveName,
  secondaryActiveName,
  onSelect,
}: CompactGroupSwitcherProps) {
  return (
    <div
      class="compact-group-switcher"
      role="tablist"
      aria-label="Editor group"
    >
      <button
        role="tab"
        aria-selected={visibleGroupId === "primary"}
        class={visibleGroupId === "primary" ? "active" : ""}
        onClick={() => onSelect("primary")}
      >
        Working: {primaryActiveName ?? "—"}
      </button>
      <button
        role="tab"
        aria-selected={visibleGroupId === "secondary"}
        class={visibleGroupId === "secondary" ? "active" : ""}
        onClick={() => onSelect("secondary")}
      >
        Reference: {secondaryActiveName ?? "—"}
      </button>
    </div>
  );
}
