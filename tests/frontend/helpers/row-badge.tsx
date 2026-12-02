import type { ComponentType } from "react";
import {
  useTranslation,
  usePluginComponent,
  type PluginHostRecord,
  type TermixApp,
} from "@termix-ssh/plugin-sdk/frontend";
import { hostBadgesFor, useHostBadges } from "@termix-ssh/plugin-sdk/ui";
import * as plugin from "../../../src/frontend/index";
import { LayeredIcon } from "../../../src/frontend/LayeredIcon";
import { getActivePreferences } from "../../../src/frontend/frame-bridge";
import {
  iconLabel,
  isCustomIcon,
  type ResolvedHostIcon,
} from "../../../src/frontend/icons";
import { useLibrary } from "../../../src/frontend/library";
import {
  useIconLayout,
  type Preferences,
} from "../../../src/frontend/preferences";
import { resolveAppearance } from "../../../src/frontend/rules";

export const ROW_BADGE_COMPONENT_ID = "host-icons.testRowBadge";

function HostIconMarkup({
  position,
  resolved,
  rule,
  label,
  emptySlot,
}: {
  position: string;
  resolved: ResolvedHostIcon | null;
  rule?: boolean;
  label?: string;
  emptySlot?: boolean;
}) {
  if (!resolved) {
    if (!emptySlot) return null;
    return (
      <span
        data-testid="host-icon-slot"
        data-host-icon-position="leading"
        aria-hidden
        className="flex shrink-0"
      />
    );
  }
  return (
    <span
      data-testid="host-icon-badge"
      data-host-icon-position={position}
      data-host-icon-source={rule ? "rule" : undefined}
      title={label}
      aria-label={label}
      role="img"
      className="flex items-center shrink-0 text-muted-foreground"
    >
      <LayeredIcon
        icon={resolved.icon}
        color={resolved.color}
        badge={resolved.badge}
        badgeColor={resolved.badgeColor}
        className="size-3.5"
      />
    </span>
  );
}

function createTestHostIconBadge(preferences: Preferences) {
  return function HostIconBadge({ host }: { host: PluginHostRecord }) {
    const { t } = useTranslation();
    useLibrary();
    const { position, anyIcon, skipEmptySlot, rules } =
      useIconLayout(preferences);
    const { resolved, rule } = resolveAppearance(host, rules);
    const label =
      resolved && !(isCustomIcon(resolved.icon) && resolved.icon.pending)
        ? iconLabel(resolved.icon, t)
        : undefined;
    return (
      <HostIconMarkup
        position={position}
        resolved={resolved}
        rule={rule !== null}
        label={label}
        emptySlot={position === "leading" && anyIcon && !skipEmptySlot}
      />
    );
  };
}

export const pluginWithRowBadge = {
  activate(app: TermixApp): void {
    plugin.activate(app);
    const prefs = getActivePreferences();
    if (prefs) {
      app.registerComponent(
        ROW_BADGE_COMPONENT_ID,
        createTestHostIconBadge(prefs) as unknown as ComponentType<
          Record<string, unknown>
        >,
      );
    }
  },
};

export function TestLegacyHostBadge({ host }: { host: PluginHostRecord }) {
  const badges = hostBadgesFor(useHostBadges(), host as never);
  const LegacyBadge = usePluginComponent(ROW_BADGE_COMPONENT_ID);
  if (badges.length === 0 || !LegacyBadge) return null;
  return <LegacyBadge host={host} />;
}
