import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const reviewed = [
  "clipboard-manager:write_text",
  "core:app:bundle_type",
  "core:app:identifier",
  "core:app:name",
  "core:app:register_listener",
  "core:app:remove_listener",
  "core:app:supports_multiple_windows",
  "core:app:tauri_version",
  "core:app:version",
  "core:event:emit",
  "core:event:emit_to",
  "core:event:listen",
  "core:event:unlisten",
  "core:image:from_bytes",
  "core:image:from_path",
  "core:image:new",
  "core:image:rgba",
  "core:image:size",
  "core:menu:append",
  "core:menu:create_default",
  "core:menu:get",
  "core:menu:insert",
  "core:menu:is_checked",
  "core:menu:is_enabled",
  "core:menu:items",
  "core:menu:new",
  "core:menu:popup",
  "core:menu:prepend",
  "core:menu:remove",
  "core:menu:remove_at",
  "core:menu:set_accelerator",
  "core:menu:set_as_app_menu",
  "core:menu:set_as_help_menu_for_nsapp",
  "core:menu:set_as_window_menu",
  "core:menu:set_as_windows_menu_for_nsapp",
  "core:menu:set_checked",
  "core:menu:set_enabled",
  "core:menu:set_icon",
  "core:menu:set_text",
  "core:menu:text",
  "core:path:basename",
  "core:path:dirname",
  "core:path:extname",
  "core:path:is_absolute",
  "core:path:join",
  "core:path:normalize",
  "core:path:resolve",
  "core:path:resolve_directory",
  "core:resources:close",
  "core:tray:get_by_id",
  "core:tray:new",
  "core:tray:remove_by_id",
  "core:tray:set_icon",
  "core:tray:set_icon_as_template",
  "core:tray:set_icon_with_as_template",
  "core:tray:set_menu",
  "core:tray:set_show_menu_on_left_click",
  "core:tray:set_temp_dir_path",
  "core:tray:set_title",
  "core:tray:set_tooltip",
  "core:tray:set_visible",
  "core:webview:get_all_webviews",
  "core:webview:internal_toggle_devtools",
  "core:webview:webview_position",
  "core:webview:webview_size",
  "core:window:activity_name",
  "core:window:available_monitors",
  "core:window:current_monitor",
  "core:window:cursor_position",
  "core:window:destroy",
  "core:window:get_all_windows",
  "core:window:inner_position",
  "core:window:inner_size",
  "core:window:internal_toggle_maximize",
  "core:window:is_always_on_top",
  "core:window:is_closable",
  "core:window:is_decorated",
  "core:window:is_enabled",
  "core:window:is_focused",
  "core:window:is_fullscreen",
  "core:window:is_maximizable",
  "core:window:is_maximized",
  "core:window:is_minimizable",
  "core:window:is_minimized",
  "core:window:is_resizable",
  "core:window:is_visible",
  "core:window:monitor_from_point",
  "core:window:outer_position",
  "core:window:outer_size",
  "core:window:primary_monitor",
  "core:window:scale_factor",
  "core:window:scene_identifier",
  "core:window:theme",
  "core:window:title",
  "deep-link:get_current",
  "dialog:message",
  "dialog:open",
  "dialog:save",
];

function effectiveCommands(manifests, permissions) {
  const commands = new Set();
  const visited = new Set();
  const pending = [...permissions];
  while (pending.length) {
    const id = pending.pop();
    if (visited.has(id)) continue;
    visited.add(id);
    const split = id.lastIndexOf(":");
    const plugin = id.slice(0, split);
    const rule = id.slice(split + 1);
    const manifest = manifests[plugin];
    if (rule === "default") {
      for (const member of manifest.default_permission.permissions) {
        pending.push(member.includes(":") ? member : plugin + ":" + member);
      }
    } else {
      const grant = manifest.permissions[rule];
      expect(grant.scope, id).toBeUndefined();
      expect(grant.commands.deny, id).toEqual([]);
      for (const name of grant.commands.allow)
        commands.add(plugin + ":" + name);
    }
  }
  return commands;
}

describe("main window command grants", () => {
  const manifests = JSON.parse(
    readFileSync("src-tauri/gen/schemas/acl-manifests.json", "utf8"),
  );
  const capability = JSON.parse(
    readFileSync("src-tauri/capabilities/default.json", "utf8"),
  );
  it("uses only the reviewed commands after resolving plugin defaults", () => {
    const commands = effectiveCommands(manifests, capability.permissions);
    expect(commands).toEqual(new Set(reviewed));
  });
  it("keeps the window local and the generated capability in sync with the source", () => {
    const generated = JSON.parse(
      readFileSync("src-tauri/gen/schemas/capabilities.json", "utf8"),
    );
    expect(capability.webviews ?? []).toEqual([]);
    expect(generated.default.webviews ?? []).toEqual([]);
    expect(generated.default.remote).toBeUndefined();
    expect(capability.windows).toEqual(["main"]);
    expect(capability.remote).toBeUndefined();
    expect(capability.local).not.toBe(false);
    expect(Object.keys(generated)).toEqual(["default"]);
    expect(generated.default.local).toBe(true);
    expect(generated.default.windows).toEqual(["main"]);
    expect(generated.default.permissions).toEqual(capability.permissions);
  });
});
