import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "preact/hooks";
import { memo } from "preact/compat";
import {
  dirChildren,
  dirname,
  expandedDirs,
  expandFirstLevel,
  loadChildren,
  memoizedSortEntries,
  openContextMenu,
  selectedDir,
  selectedPath,
  toggleExpanded,
} from "./fileTreeStore";
import { workspaceSession } from "../settings/store";
import type { FsEntry } from "./types";

interface FileTreeProps {
  rootPath: string;
  onOpenFile: (path: string, name: string) => void | Promise<void>;
}

function getVisibleTreeItems(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>('[role="treeitem"]'));
}

export function FileTree({ rootPath, onOpenFile }: FileTreeProps) {
  useEffect(() => {
    void workspaceSession.value;
    void expandFirstLevel(rootPath);
  }, [rootPath]);

  const entries = dirChildren.value.get(rootPath);

  const sortedEntries = useMemo(() => {
    return entries ? memoizedSortEntries(entries) : [];
  }, [entries]);

  const treeRef = useRef<HTMLUListElement>(null);

  useEffect(() => {
    const tree = treeRef.current;
    if (!tree) return;
    const firstItem = tree.querySelector<HTMLElement>('[role="treeitem"]');
    if (firstItem) {
      firstItem.setAttribute("tabindex", "0");
    }
  }, [entries]);

  const handleKeyDown = useCallback((e: KeyboardEvent) => {
    const tree = treeRef.current;
    if (!tree) return;

    const treeItems = getVisibleTreeItems(tree);
    if (treeItems.length === 0) return;

    let focusedIndex = -1;
    for (let i = 0; i < treeItems.length; i++) {
      if (treeItems[i] === document.activeElement) {
        focusedIndex = i;
        break;
      }
    }

    const focusItem = (idx: number) => {
      const clamped = Math.max(0, Math.min(idx, treeItems.length - 1));
      treeItems.forEach((el) => el.setAttribute("tabindex", "-1"));
      treeItems[clamped].setAttribute("tabindex", "0");
      treeItems[clamped].focus();
    };

    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        focusItem(focusedIndex + 1);
        return;
      case "ArrowUp":
        e.preventDefault();
        focusItem(focusedIndex - 1);
        return;
      case "Home":
        e.preventDefault();
        focusItem(0);
        return;
      case "End":
        e.preventDefault();
        focusItem(treeItems.length - 1);
        return;
      case "ArrowRight": {
        e.preventDefault();
        if (focusedIndex === -1) return;
        const item = treeItems[focusedIndex];
        const path = item.getAttribute("data-tree-path");
        if (!path) return;
        if (item.getAttribute("aria-expanded") === "false") {
          item.click();
        } else if (item.getAttribute("aria-expanded") === "true") {
          const firstChild = treeItems[focusedIndex + 1];
          if (
            firstChild &&
            parseInt(firstChild.getAttribute("data-tree-depth") || "0") >
              parseInt(item.getAttribute("data-tree-depth") || "0")
          ) {
            focusItem(focusedIndex + 1);
          }
        }
        return;
      }
      case "ArrowLeft": {
        e.preventDefault();
        if (focusedIndex === -1) return;
        const item = treeItems[focusedIndex];
        const path = item.getAttribute("data-tree-path");
        if (!path) return;
        if (item.getAttribute("aria-expanded") === "true") {
          item.click();
        } else {
          const myDepth = parseInt(item.getAttribute("data-tree-depth") || "0");
          for (let i = focusedIndex - 1; i >= 0; i--) {
            if (
              parseInt(treeItems[i].getAttribute("data-tree-depth") || "0") <
              myDepth
            ) {
              focusItem(i);
              return;
            }
          }
        }
        return;
      }
      case "Enter":
      case " ":
        e.preventDefault();
        if (focusedIndex !== -1) {
          treeItems[focusedIndex].click();
        }
        return;
      default:
        return;
    }
  }, []);

  if (!entries) return null;

  return (
    <ul
      ref={treeRef}
      class="file-tree"
      role="tree"
      aria-label="File tree"
      onKeyDown={handleKeyDown}
    >
      {sortedEntries.map((entry) => (
        <FileTreeNode
          key={entry.path}
          entry={entry}
          onOpenFile={onOpenFile}
          depth={0}
        />
      ))}
    </ul>
  );
}

const FileTreeNodeComponent = function FileTreeNode({
  entry,
  onOpenFile,
  depth = 0,
}: {
  entry: FsEntry;
  onOpenFile: (path: string, name: string) => void | Promise<void>;
  depth?: number;
}) {
  const expanded = expandedDirs.value.has(entry.path);
  const children = dirChildren.value.get(entry.path);
  const selected = selectedPath.value === entry.path;
  const [openError, setOpenError] = useState(false);

  const handleClick = async () => {
    selectedPath.value = entry.path;
    if (!entry.isDir) {
      selectedDir.value = dirname(entry.path);
      setOpenError(false);
      try {
        await onOpenFile(entry.path, entry.name);
      } catch {
        setOpenError(true);
      }
      return;
    }
    selectedDir.value = entry.path;
    if (!expanded && !children) {
      await loadChildren(entry.path);
    }
    toggleExpanded(entry.path);
  };

  const renderedChildren = useMemo(() => {
    if (!entry.isDir || !expanded || !children) return null;
    const sortedChildren = memoizedSortEntries(children);
    return (
      <ul class="file-tree" role="group" aria-label={entry.name}>
        {sortedChildren.map((child) => (
          <FileTreeNode
            key={child.path}
            entry={child}
            onOpenFile={onOpenFile}
            depth={depth + 1}
          />
        ))}
      </ul>
    );
  }, [entry.isDir, entry.name, expanded, children, onOpenFile, depth]);

  return (
    <li role="none">
      <button
        class={`file-tree-item ${selected ? "selected" : ""}`}
        role="treeitem"
        aria-expanded={entry.isDir ? expanded : undefined}
        aria-selected={selected}
        data-tree-path={entry.path}
        data-tree-depth={depth}
        tabindex={-1}
        onClick={handleClick}
        onContextMenu={(e) => {
          e.preventDefault();
          openContextMenu(entry, e.clientX, e.clientY);
        }}
      >
        <span class="file-tree-marker">
          {entry.isDir ? (expanded ? "▾" : "▸") : ""}
        </span>
        {entry.name}
      </button>
      {openError && (
        <p class="file-tree-open-error" role="alert">
          Couldn't open "{entry.name}": it may have been moved, renamed, or
          deleted.
        </p>
      )}
      {renderedChildren}
    </li>
  );
};

export const FileTreeNode = memo(
  FileTreeNodeComponent,
  (prevProps, nextProps) => {
    return (
      prevProps.entry.path === nextProps.entry.path &&
      prevProps.entry.name === nextProps.entry.name &&
      prevProps.entry.isDir === nextProps.entry.isDir &&
      prevProps.onOpenFile === nextProps.onOpenFile &&
      prevProps.depth === nextProps.depth
    );
  },
);
