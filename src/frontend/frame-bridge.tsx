import { useEffect, useSyncExternalStore } from "react";
import {
  useHosts,
  usePluginApi,
  useSettings,
  type PluginApiClient,
  type TermixApp,
} from "@termix-ssh/plugin-sdk/frontend";
import { ensureLibrary, refreshLibrary, useLibrary } from "./library";
import {
  BASE_PROPERTY,
  DEFAULT_POSITION,
  DEFAULT_SIZE,
  POSITION_KEY,
  SCALE_PROPERTY,
  SIZE_KEY,
  normalizePosition,
  normalizeSize,
  type Preferences,
} from "./preferences";
import { RULES_KEY, type IconRule } from "./rules";
import {
  collectTextIcons,
  collectUsedIcons,
  usedIcons,
  usedTextIcons,
} from "./used-text";

export const LIBRARY_CHANGED_ACTION = "host-icons.library-changed";
export const OPEN_MANAGE_ACTION = "host-icons.open-manage";
export const OPEN_RULE_LOOK_ACTION = "host-icons.open-rule-look";
export const OPEN_HELP_ACTION = "host-icons.open-help";
export const SET_BADGE_OPEN_ACTION = "host-icons.set-badge-open";
export const WATCH_BADGE_OPEN_ACTION = "host-icons.watch-badge-open";
export const UNWATCH_BADGE_OPEN_ACTION = "host-icons.unwatch-badge-open";
export const EDIT_HOST_ICON_ACTION = "host-icons.edit-host-icon";
export const OVERLAY_FRAME_ATTRIBUTE = "data-host-icons-overlay-frame";

const VIEW_BASE_SIZE = {
  leading: "1.375rem",
  after: "0.875rem",
} as const;

export interface ManageOverlayRequest {
  onClosed?: () => void;
}

export interface RuleLookOverlayRequest {
  rule: IconRule;
  n: number;
  onSave: (patch: Partial<IconRule>) => void;
}

export interface OverlayDialogsState {
  manage: ManageOverlayRequest | null;
  ruleLook: RuleLookOverlayRequest | null;
  help: boolean;
}

let currentApp: TermixApp | null = null;
let activePreferences: Preferences | null = null;

let overlayDialogs: OverlayDialogsState = {
  manage: null,
  ruleLook: null,
  help: false,
};
const overlayListeners = new Set<() => void>();

let remoteBadgeOpen: boolean | null = null;
const badgeWatchers = new Map<string, (open: boolean) => void>();

function emitOverlayDialogs() {
  for (const listener of overlayListeners) listener();
}

export function getActivePreferences(): Preferences | null {
  return activePreferences;
}

export function isViewFrame(): boolean {
  return currentApp?.frame?.role === "view";
}

export function invokePrivate(
  id: string,
  ...args: unknown[]
): Promise<unknown> {
  return currentApp ? currentApp.invokeAction(id, ...args) : Promise.resolve();
}

/**
 * Refreshes the local library store and, when running inside an isolated view
 * frame, tells the background frame to refresh its copy too.
 */
export async function refreshLibraryEverywhere(
  api: PluginApiClient,
): Promise<boolean> {
  const ok = await refreshLibrary(api);
  if (ok && isViewFrame()) void invokePrivate(LIBRARY_CHANGED_ACTION);
  return ok;
}

export function closeManageOverlay(): void {
  const closed = overlayDialogs.manage?.onClosed;
  if (!overlayDialogs.manage) return;
  overlayDialogs = { ...overlayDialogs, manage: null };
  emitOverlayDialogs();
  closed?.();
}

export function closeRuleLookOverlay(): void {
  if (!overlayDialogs.ruleLook) return;
  overlayDialogs = { ...overlayDialogs, ruleLook: null };
  emitOverlayDialogs();
}

export function closeHelpOverlay(): void {
  if (!overlayDialogs.help) return;
  overlayDialogs = { ...overlayDialogs, help: false };
  emitOverlayDialogs();
}

export function useOverlayDialogs(): OverlayDialogsState {
  return useSyncExternalStore(
    (listener) => {
      overlayListeners.add(listener);
      return () => overlayListeners.delete(listener);
    },
    () => overlayDialogs,
    () => overlayDialogs,
  );
}

/**
 * Binds module-level bridge state and private cross-frame actions for the
 * active plugin instance. View frames call these actions to reach the
 * background frame's shell.overlay dialogs and shared stores.
 */
export function bindFrameBridge(
  app: TermixApp,
  preferences: Preferences,
): void {
  currentApp = app;
  activePreferences = preferences;
  const isBackground = app.frame?.role === "background";
  if (isBackground) {
    document.documentElement.setAttribute(OVERLAY_FRAME_ATTRIBUTE, "");
  }

  app.registerAction(
    LIBRARY_CHANGED_ACTION,
    async () => {
      await refreshLibrary(app.api);
    },
    { private: true },
  );

  app.registerAction(
    OPEN_MANAGE_ACTION,
    (onClosed?: () => void) => {
      overlayDialogs = {
        ...overlayDialogs,
        manage: { onClosed },
      };
      emitOverlayDialogs();
    },
    { private: true },
  );

  app.registerAction(
    OPEN_RULE_LOOK_ACTION,
    (
      init: { rule: IconRule; n: number },
      onSave: (patch: Partial<IconRule>) => void,
    ) => {
      overlayDialogs = {
        ...overlayDialogs,
        ruleLook: {
          rule: init.rule,
          n: init.n,
          onSave,
        },
      };
      emitOverlayDialogs();
    },
    { private: true },
  );

  app.registerAction(
    OPEN_HELP_ACTION,
    () => {
      overlayDialogs = { ...overlayDialogs, help: true };
      emitOverlayDialogs();
    },
    { private: true },
  );

  app.registerAction(
    SET_BADGE_OPEN_ACTION,
    (open: boolean | null) => {
      if (open === null) {
        remoteBadgeOpen = null;
        return;
      }
      remoteBadgeOpen = Boolean(open);
      for (const watcher of badgeWatchers.values()) watcher(remoteBadgeOpen);
    },
    { private: true },
  );

  app.registerAction(
    WATCH_BADGE_OPEN_ACTION,
    (id: string, watcher: (open: boolean) => void) => {
      badgeWatchers.set(id, watcher);
      if (remoteBadgeOpen !== null) watcher(remoteBadgeOpen);
    },
    { private: true },
  );

  app.registerAction(
    UNWATCH_BADGE_OPEN_ACTION,
    (id: string) => {
      badgeWatchers.delete(id);
    },
    { private: true },
  );

  app.onDispose(() => {
    if (isBackground) {
      document.documentElement.removeAttribute(OVERLAY_FRAME_ATTRIBUTE);
    }
    if (currentApp === app) currentApp = null;
    if (activePreferences === preferences) activePreferences = null;
    remoteBadgeOpen = null;
    badgeWatchers.clear();
    if (
      overlayDialogs.manage ||
      overlayDialogs.ruleLook ||
      overlayDialogs.help
    ) {
      overlayDialogs = { manage: null, ruleLook: null, help: false };
      emitOverlayDialogs();
    }
  });
}

function ViewFrameSyncInner() {
  const api = usePluginApi();
  const { hosts } = useHosts();
  const { values, loaded } = useSettings("user");
  useLibrary();

  useEffect(() => {
    void ensureLibrary(api);
  }, [api]);

  useEffect(() => {
    const rawRules = loaded ? values[RULES_KEY] : undefined;
    usedTextIcons.set(collectTextIcons(hosts, rawRules));
    usedIcons.set(collectUsedIcons(hosts, rawRules));
  }, [hosts, loaded, values]);

  const position = loaded
    ? normalizePosition(values[POSITION_KEY])
    : DEFAULT_POSITION;
  const size = loaded ? normalizeSize(values[SIZE_KEY]) : DEFAULT_SIZE;

  useEffect(() => {
    const root = document.documentElement.style;
    root.setProperty(SCALE_PROPERTY, String(size / 100));
    root.setProperty(BASE_PROPERTY, VIEW_BASE_SIZE[position]);
    return () => {
      root.removeProperty(SCALE_PROPERTY);
      root.removeProperty(BASE_PROPERTY);
    };
  }, [position, size]);

  return null;
}

/**
 * Bootstraps library, used-icon shortcuts, and picker scaling CSS variables
 * inside isolated settings view frames without affecting in-page/single-tree
 * unit tests where shell.overlay already runs preferences sync.
 */
export function ViewFrameSync() {
  if (!isViewFrame()) return null;
  return <ViewFrameSyncInner />;
}
