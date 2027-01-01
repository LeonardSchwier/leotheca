import {
  FrontmatterPropertiesPanel,
  type FrontmatterPropertiesPanelProps,
} from "../../editor/FrontmatterPropertiesPanel";
import { BacklinksPanel } from "../../linking/BacklinksPanel";
import { Icon as RegistryIcon } from "@leonardschwier/leoforma";

export type InspectorTab = "properties" | "backlinks";

export interface InspectorProps {
  activeTab: InspectorTab;
  onSetActiveTab: (tab: InspectorTab) => void;
  onClose: () => void;
  properties: FrontmatterPropertiesPanelProps;
  path: string;
  onOpenFile: (path: string, name: string) => void | Promise<void>;
}

export function Inspector({
  activeTab,
  onSetActiveTab,
  onClose,
  properties,
  path,
  onOpenFile,
}: InspectorProps) {
  const effectiveTab: InspectorTab =
    activeTab === "properties" && !properties.enabled ? "backlinks" : activeTab;

  return (
    <aside class="inspector" aria-label="Note inspector">
      <div class="inspector-header">
        <div class="inspector-tabs" role="tablist" aria-label="Inspector tabs">
          {properties.enabled && (
            <button
              type="button"
              role="tab"
              aria-selected={effectiveTab === "properties"}
              class={effectiveTab === "properties" ? "active" : ""}
              onClick={() => onSetActiveTab("properties")}
            >
              Properties
            </button>
          )}
          <button
            type="button"
            role="tab"
            aria-selected={effectiveTab === "backlinks"}
            class={effectiveTab === "backlinks" ? "active" : ""}
            onClick={() => onSetActiveTab("backlinks")}
          >
            Backlinks
          </button>
        </div>
        <button
          type="button"
          class="icon-button"
          aria-label="Close Inspector"
          onClick={onClose}
        >
          <RegistryIcon name="close" size={16} />
        </button>
      </div>
      <div class="inspector-content">
        {effectiveTab === "properties" ? (
          <FrontmatterPropertiesPanel {...properties} />
        ) : (
          <BacklinksPanel path={path} onOpenFile={onOpenFile} />
        )}
      </div>
    </aside>
  );
}
