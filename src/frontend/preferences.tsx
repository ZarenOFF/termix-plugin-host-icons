import { useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import {
  useHosts,
  usePluginApi,
  useSettings,
} from "@termix-ssh/plugin-sdk/frontend";
import { isCustomId, refreshLibrary, useLibrary } from "./library";
import {
  collectTextIcons,
  collectUsedIcons,
  usedIcons,
  usedTextIcons,
} from "./used-text";
import {
  NO_RULES,
  RULES_KEY,
  activeRules,
  resolveAppearance,
  sameRuleLists,
  type RuleList,
} from "./rules";

/** User setting keys, as declared in manifest.json. */
export const POSITION_KEY = "position";
export const SKIP_EMPTY_SLOT_KEY = "skipEmptySlot";
export const SIZE_KEY = "size";

/** Icon size in percent inside Termix's leading icon slot (50-100%). */
export const DEFAULT_SIZE = 100;
export const MIN_SIZE = 50;
export const MAX_SIZE = 100;

/** Scales picker previews to match the user's Icon size setting. */
export const SCALE_PROPERTY = "--host-icons-scale";

/**
 * The list's icon size for the position, before scaling. host-icons.css draws
 * the picker's icons at it so previews match the Hosts list.
 */
export const BASE_PROPERTY = "--host-icons-base";

/** A stored percent, rounded and clamped to min-max; DEFAULT_SIZE when unusable. */
export function normalizePercent(
  value: unknown,
  min: number,
  max: number,
): number {
  if (typeof value === "string" && value.trim() === "") return DEFAULT_SIZE;
  const size = typeof value === "string" ? Number(value) : value;
  if (typeof size !== "number" || !Number.isFinite(size)) return DEFAULT_SIZE;
  return Math.min(max, Math.max(min, Math.round(size)));
}

export function normalizeSize(value: unknown): number {
  return normalizePercent(value, MIN_SIZE, MAX_SIZE);
}

export const ICON_POSITIONS = ["leading", "after"] as const;

/**
 * leading: drawn left of the host name via Termix's registerHostIcon slot.
 * after: drawn after the host name via registerHostBadge.
 */
export type IconPosition = (typeof ICON_POSITIONS)[number];

export const DEFAULT_POSITION: IconPosition = "leading";

const BASE_SIZE: Record<IconPosition, string> = {
  leading: "1.375rem",
  after: "0.875rem",
};

/**
 * Normalizes a stored position. Legacy "large" and "small" values map to
 * "leading" so existing user settings keep showing icons left of the name.
 */
export function normalizePosition(value: unknown): IconPosition {
  return value === "after" ? "after" : DEFAULT_POSITION;
}

/**
 * What every host row needs to place and choose its icon, worked out once:
 * the user's icon position, size, rules, and whether any host has an icon at
 * all. Each row asking useSettings itself would be one request per host.
 */
export interface IconLayout {
  position: IconPosition;
  /** Icon size in percent (50-100) inside Termix's leading icon slot. */
  size: number;
  /**
   * Some host has an icon, its own or one a rule gives it. Leading icons can
   * then keep an empty slot on hosts without one, so names line up; with no
   * icons anywhere, rows stay as the layout draws them.
   */
  anyIcon: boolean;
  /** The user turned the empty slot off: only hosts with an icon move over. */
  skipEmptySlot: boolean;
  /** Rules that can apply, one list per level, first match wins. */
  rules: readonly RuleList[];
}

export interface Preferences {
  get: () => IconLayout;
  set: (next: IconLayout) => void;
  subscribe: (listener: () => void) => () => void;
}

export function createPreferences(): Preferences {
  let layout: IconLayout = {
    position: DEFAULT_POSITION,
    size: DEFAULT_SIZE,
    anyIcon: false,
    skipEmptySlot: true,
    rules: NO_RULES,
  };
  const listeners = new Set<() => void>();
  return {
    get: () => layout,
    set: (next) => {
      if (
        next.position === layout.position &&
        next.size === layout.size &&
        next.anyIcon === layout.anyIcon &&
        next.skipEmptySlot === layout.skipEmptySlot &&
        sameRuleLists(next.rules, layout.rules)
      )
        return;
      layout = { ...next };
      for (const listener of listeners) listener();
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

export function useIconLayout(preferences: Preferences): IconLayout {
  return useSyncExternalStore(
    preferences.subscribe,
    preferences.get,
    preferences.get,
  );
}

/**
 * Mounted once through the shell.overlay slot. useSettings reads again when
 * the user saves a setting, and useHosts follows the host list, so rows
 * follow both without a reload. It also loads the library of uploaded icons
 * into its store, and again for an uploaded id it does not know; whoever
 * changes the library refreshes that store, and the host icons, which only
 * read it, follow.
 */
export function createPreferencesSync(preferences: Preferences) {
  return function HostIconsPreferences() {
    const { values, loaded } = useSettings("user");
    const { hosts } = useHosts();
    const api = usePluginApi();
    // Uploaded icons resolve through the library, so what is active and what
    // is drawn changes when it loads or changes.
    const library = useLibrary();
    useEffect(() => {
      void refreshLibrary(api);
    }, [api]);
    // Someone else may upload an icon and give it to a shared host after the
    // library loaded here. An uploaded id the library does not know reads it
    // again, once per id, so a deleted icon does not ask over and over.
    const askedFor = useRef(new Set<string>());
    useEffect(() => {
      if (!library.loaded) return;
      const used = collectUsedIcons(hosts, loaded ? values[RULES_KEY] : []);
      const missing = used.filter(
        (id) =>
          isCustomId(id) && !library.byId.has(id) && !askedFor.current.has(id),
      );
      if (missing.length === 0) return;
      for (const id of missing) askedFor.current.add(id);
      void refreshLibrary(api);
    }, [api, hosts, library, loaded, values]);
    const position = loaded
      ? normalizePosition(values[POSITION_KEY])
      : preferences.get().position;
    const size = loaded
      ? normalizeSize(values[SIZE_KEY])
      : preferences.get().size;
    const skipEmptySlot = loaded
      ? values[SKIP_EMPTY_SLOT_KEY] !== false
      : preferences.get().skipEmptySlot;
    // Only the user's own rules for now. An admin's would be one more list.
    const rulesJson = loaded ? JSON.stringify(values[RULES_KEY] ?? []) : null;
    const userRules = useMemo(
      () => (rulesJson === null ? null : activeRules(JSON.parse(rulesJson))),
      // activeRules looks icons up in the library, which is not an argument.
      [rulesJson, library],
    );
    const rules = useMemo(
      () => (userRules ? [userRules] : preferences.get().rules),
      [userRules],
    );
    const anyIcon = hosts.some(
      (host) => resolveAppearance(host, rules).resolved !== null,
    );
    useEffect(() => {
      preferences.set({ position, size, anyIcon, skipEmptySlot, rules });
    }, [position, size, anyIcon, skipEmptySlot, rules]);
    // Text icons are typed, not listed, so the Text filter offers these
    // again; the picker's first section shows every icon in use.
    useEffect(() => {
      const rawRules = loaded ? values[RULES_KEY] : undefined;
      usedTextIcons.set(collectTextIcons(hosts, rawRules));
      usedIcons.set(collectUsedIcons(hosts, rawRules));
    }, [hosts, loaded, values]);
    const scale = loaded ? String(size / 100) : null;
    useEffect(() => {
      if (scale === null) return;
      const root = document.documentElement.style;
      root.setProperty(SCALE_PROPERTY, scale);
      return () => {
        root.removeProperty(SCALE_PROPERTY);
      };
    }, [scale]);
    const base = loaded ? BASE_SIZE[position] : null;
    useEffect(() => {
      if (base === null) return;
      const root = document.documentElement.style;
      root.setProperty(BASE_PROPERTY, base);
      return () => {
        root.removeProperty(BASE_PROPERTY);
      };
    }, [base]);
    return null;
  };
}
