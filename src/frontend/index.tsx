import type {
  PluginHostRecord,
  TermixApp,
} from "@termix-ssh/plugin-sdk/frontend";
import "./host-icons.css";
import {
  BADGE_ID,
  BADGE_ORDER,
  createHostIconBadgeValue,
  createHostIconValue,
} from "./badge";
import {
  ChangeIconMenuIcon,
  MENU_ITEM_ID,
  OVERLAY_ACTION_ID,
  OVERLAY_SLOT,
  canChangeIcon,
  createChangeIconOverlay,
  createPickerState,
} from "./change-icon";
import { EDIT_HOST_ICON_ACTION, bindFrameBridge } from "./frame-bridge";
import { resetRasterCache, resetThemeColorCache } from "./host-icon-data";
import { library } from "./library";
import { createPreferences, createPreferencesSync } from "./preferences";
import { usedIcons, usedTextIcons } from "./used-text";
import { RULES_FIELD_COMPONENT, RulesField } from "./rules-editor";
import {
  BADGE_COLOR_FIELD_COMPONENT,
  BADGE_FIELD_COMPONENT,
  BadgeColorField,
  BadgeField,
  COLOR_FIELD_COMPONENT,
  ColorField,
  ICON_FIELD_COMPONENT,
  LIBRARY_FIELD_COMPONENT,
  LibraryField,
  IconField,
  SIZE_FIELD_COMPONENT,
  SizeField,
} from "./settings";
import { HELP_FIELD_COMPONENT, HelpField } from "./help";

export const PREFERENCES_ACTION_ID = "host-icons.preferences";

export function activate(app: TermixApp): void {
  app.registerSettingsComponent(ICON_FIELD_COMPONENT, IconField);
  app.registerSettingsComponent(COLOR_FIELD_COMPONENT, ColorField);
  app.registerSettingsComponent(BADGE_FIELD_COMPONENT, BadgeField);
  app.registerSettingsComponent(BADGE_COLOR_FIELD_COMPONENT, BadgeColorField);
  app.registerSettingsComponent(RULES_FIELD_COMPONENT, RulesField);
  app.registerSettingsComponent(SIZE_FIELD_COMPONENT, SizeField);
  app.registerSettingsComponent(LIBRARY_FIELD_COMPONENT, LibraryField);
  app.registerSettingsComponent(HELP_FIELD_COMPONENT, HelpField);

  const preferences = createPreferences();
  bindFrameBridge(app, preferences);
  app.registerSlotContribution(OVERLAY_SLOT, {
    actionId: PREFERENCES_ACTION_ID,
    titleKey: "settings.user.position.label",
    kind: "component",
    component: createPreferencesSync(preferences),
  });
  app.registerHostIcon?.({
    id: BADGE_ID,
    when: () => true,
    useValue: createHostIconValue(preferences),
    order: BADGE_ORDER,
  });
  app.registerHostBadge({
    id: BADGE_ID,
    when: () => true,
    useValue: createHostIconBadgeValue(preferences, EDIT_HOST_ICON_ACTION),
    order: BADGE_ORDER,
  });

  const picker = createPickerState();
  app.registerAction(
    EDIT_HOST_ICON_ACTION,
    (host: PluginHostRecord) => {
      if (host && canChangeIcon(host)) picker.open(String(host.id));
    },
    { private: true },
  );
  app.registerSlotContribution(OVERLAY_SLOT, {
    actionId: OVERLAY_ACTION_ID,
    titleKey: "menu.changeIcon",
    kind: "component",
    component: createChangeIconOverlay(picker, preferences),
  });
  app.registerHostContextMenuItem({
    id: MENU_ITEM_ID,
    titleKey: "menu.changeIcon",
    icon: ChangeIconMenuIcon,
    when: canChangeIcon,
    run: (host) => picker.open(host.id),
  });
  app.registerPaletteEntry({
    id: MENU_ITEM_ID,
    titleKey: "menu.changeIcon",
    icon: ChangeIconMenuIcon,
    keywords: ["icon", "color"],
    scope: "host",
    when: (host) => host !== undefined && canChangeIcon(host),
    run: (_shell, host) => {
      if (host) picker.open(host.id);
    },
  });
  app.onDispose(picker.close);
  app.onDispose(library.reset);
  app.onDispose(usedTextIcons.reset);
  app.onDispose(usedIcons.reset);
  app.onDispose(resetRasterCache);
  app.onDispose(resetThemeColorCache);
}
