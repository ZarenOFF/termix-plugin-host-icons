import {
  useTranslation,
  type DataResult,
  type DataValue,
  type PluginHostRecord,
} from "@termix-ssh/plugin-sdk/frontend";
import { canChangeIcon } from "./change-icon";
import {
  EMPTY_SLOT_IMAGE,
  buildHostIconValue,
  useRasterizedIcons,
  useThemeIconColor,
} from "./host-icon-data";
import { iconLabel, isBrandIcon, isCustomIcon, isTextIcon } from "./icons";
import { useLibrary } from "./library";
import { useIconLayout, type Preferences } from "./preferences";
import { resolveAppearance } from "./rules";

export const BADGE_ID = "host-icon";

/** Runs before other plugins' host icons and badges. */
export const BADGE_ORDER = -100;

/**
 * Leading host icon hook for Termix 26.12+ (`app.registerHostIcon`).
 * Active when the user's position is "leading" (the default). Serializes
 * Lucide icons, brand logos, text icons, uploaded images, and corner badges
 * at the user's Icon size setting (50-100% of the slot). When `skipEmptySlot`
 * is off and at least one host has an icon, emits a transparent SVG so
 * layouts align host names.
 */
export function createHostIconValue(preferences: Preferences) {
  return function useHostIconValue(host: PluginHostRecord): DataResult {
    const { t } = useTranslation();
    useLibrary();
    const themeColor = useThemeIconColor();
    useRasterizedIcons();
    const { position, size, anyIcon, skipEmptySlot, rules } =
      useIconLayout(preferences);
    if (position !== "leading") return null;

    const { resolved } = resolveAppearance(host, rules);
    if (!resolved) {
      if (anyIcon && !skipEmptySlot) {
        return { shape: "icon", image: EMPTY_SLOT_IMAGE };
      }
      return null;
    }
    if (isCustomIcon(resolved.icon) && resolved.icon.pending) return null;

    const label = iconLabel(resolved.icon, t);
    return buildHostIconValue(resolved, label, themeColor, size / 100);
  };
}

/**
 * Trailing host badge hook (`app.registerHostBadge`).
 * Active only when position is "after", drawing the host's icon and corner
 * badge after the host name (clickable to open Change icon). When position
 * is "leading", returns null because `registerHostIcon` draws both the icon
 * and its corner badge on the left.
 */
export function createHostIconBadgeValue(
  preferences: Preferences,
  editActionId?: string,
) {
  return function useHostIconBadgeValue(host: PluginHostRecord): DataResult {
    const { t } = useTranslation();
    useLibrary();
    const { position, rules } = useIconLayout(preferences);
    if (position !== "after") return null;

    const { resolved } = resolveAppearance(host, rules);
    if (!resolved) return null;
    if (isCustomIcon(resolved.icon) && resolved.icon.pending) return null;

    const actionId =
      editActionId && canChangeIcon(host) ? editActionId : undefined;
    const label = iconLabel(resolved.icon, t);
    const color = resolved.color ?? undefined;
    const parts: DataValue[] = [];

    if (isTextIcon(resolved.icon)) {
      if (resolved.icon.style === "plain") {
        parts.push({
          shape: "text",
          text: resolved.icon.text,
          tooltip: label,
          ...(color ? { color } : {}),
          ...(actionId ? { actionId } : {}),
        });
      } else {
        parts.push({
          shape: "badge",
          variant: resolved.icon.style === "plate" ? "filled" : "outline",
          label: resolved.icon.text,
          tooltip: label,
          ...(color ? { color } : {}),
          ...(actionId ? { actionId } : {}),
        });
      }
    } else if (!isBrandIcon(resolved.icon) && !isCustomIcon(resolved.icon)) {
      parts.push({
        shape: "badge",
        variant: "icon",
        icon: resolved.icon.lucide,
        label,
        tooltip: label,
        ...(color ? { color } : {}),
        ...(actionId ? { actionId } : {}),
      });
    } else {
      parts.push({
        shape: "badge",
        variant: "icon",
        icon: "Server",
        label,
        tooltip: label,
        ...(color ? { color } : {}),
        ...(actionId ? { actionId } : {}),
      });
    }

    if (resolved.badge) {
      if (resolved.badge.kind === "dot") {
        parts.push({ shape: "dot", tone: "default", label });
      } else {
        parts.push({
          shape: "badge",
          variant: "filled",
          label: resolved.badge.text,
          ...(resolved.badgeColor ? { color: resolved.badgeColor } : {}),
        });
      }
    }

    return parts.length === 1 ? parts[0]! : parts;
  };
}
