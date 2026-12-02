import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "@testing-library/react";
import {
  renderWithApp,
  type RenderedPluginApp,
} from "@termix-ssh/plugin-sdk/testing";
import type { PluginManifest } from "@termix-ssh/plugin-sdk/manifest";
import * as plugin from "../../src/frontend/index";
import { EMPTY_SLOT_IMAGE } from "../../src/frontend/host-icon-data";
import {
  BASE_PROPERTY,
  DEFAULT_POSITION,
  SCALE_PROPERTY,
  createPreferences,
  normalizePosition,
  normalizeSize,
} from "../../src/frontend/preferences";
import manifestJson from "../../manifest.json";
import locales from "../../locales/en.json";

const userSettings: { values: Record<string, unknown> } = { values: {} };
vi.mock("@termix-ssh/plugin-sdk/frontend", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useSettings: () => ({ ...userSettings, loaded: true, save: vi.fn() }),
}));

const manifest = manifestJson as unknown as PluginManifest;
const css = readFileSync(resolve("src/frontend/host-icons.css"), "utf8");
const scale = () =>
  document.documentElement.style.getPropertyValue(SCALE_PROPERTY);

type TestHost = Record<string, unknown> & { id: string; name: string };

const withIcon: TestHost = {
  id: "1",
  name: "db-1",
  ip: "10.0.0.1",
  port: 22,
  pluginSettings: { "host-icons": { icon: "database" } },
};
const plain: TestHost = {
  id: "2",
  name: "web-1",
  ip: "10.0.0.2",
  port: 22,
  pluginSettings: {},
};

let rendered: RenderedPluginApp | null = null;

beforeEach(() => {
  userSettings.values = {};
});

afterEach(async () => {
  await rendered?.deactivate();
  rendered = null;
});

async function mountWithSettings(
  position?: string,
  hosts = [withIcon, plain],
  extra: Record<string, unknown> = {},
) {
  userSettings.values = { ...(position ? { position } : {}), ...extra };
  rendered = await renderWithApp(plugin, {
    manifest,
    locales,
    hosts,
  });
  rendered.renderSlot("shell.overlay");
  await act(async () => {});
  return rendered;
}

describe("icon position setting", () => {
  it("is a user select with leading as the default", () => {
    const field = manifest.contributes?.settings?.user?.find(
      (entry) => entry.key === "position",
    );
    expect(field?.type).toBe("select");
    expect(field?.default).toBe(DEFAULT_POSITION);
    expect(field?.options?.map((option) => option.value)).toEqual([
      "leading",
      "after",
    ]);
  });

  it("maps legacy large/small and unknown values to leading", () => {
    expect(normalizePosition("leading")).toBe("leading");
    expect(normalizePosition("large")).toBe("leading");
    expect(normalizePosition("small")).toBe("leading");
    expect(normalizePosition("after")).toBe("after");
    expect(normalizePosition("middle")).toBe("leading");
    expect(normalizePosition(undefined)).toBe("leading");
  });

  it("does not declare removed folderSize setting", () => {
    const keys =
      manifest.contributes?.settings?.user?.map((entry) => entry.key) ?? [];
    expect(keys).not.toContain("folderSize");
  });

  it("tells subscribers only about real changes", () => {
    const preferences = createPreferences();
    const listener = vi.fn();
    preferences.subscribe(listener);
    const rules: never[] = [];
    preferences.set({
      position: "leading",
      size: 100,
      anyIcon: false,
      skipEmptySlot: true,
      rules,
    });
    expect(listener).not.toHaveBeenCalled();
    preferences.set({
      position: "after",
      size: 100,
      anyIcon: false,
      skipEmptySlot: true,
      rules,
    });
    preferences.set({
      position: "after",
      size: 80,
      anyIcon: true,
      skipEmptySlot: true,
      rules,
    });
    expect(listener).toHaveBeenCalledTimes(2);
    expect(preferences.get()).toEqual({
      position: "after",
      size: 80,
      anyIcon: true,
      skipEmptySlot: true,
      rules,
    });
  });

  it("tells the picker the list's icon size for the position", async () => {
    const base = () =>
      document.documentElement.style.getPropertyValue(BASE_PROPERTY);
    await mountWithSettings("after");
    expect(base()).toBe("0.875rem");
    await act(async () => {
      await rendered!.deactivate();
    });
    rendered = null;
    expect(base()).toBe("");
    expect(css).toContain(
      "var(--host-icons-base, 1.375rem) * var(--host-icons-scale, 1)",
    );
  });
});

describe("icon size setting", () => {
  it("is a user custom field clamped to 50-100%, 100 by default", () => {
    const field = manifest.contributes?.settings?.user?.find(
      (entry) => entry.key === "size",
    );
    expect(field).toMatchObject({
      type: "custom",
      component: "icon-size",
      default: 100,
    });
    expect(normalizeSize(80)).toBe(80);
    expect(normalizeSize("75")).toBe(75);
    expect(normalizeSize(10)).toBe(50);
    expect(normalizeSize(150)).toBe(100);
    expect(normalizeSize(undefined)).toBe(100);
    expect(normalizeSize("")).toBe(100);
  });

  it("sets --host-icons-scale and scales leading icon SVG viewBox", async () => {
    const app = await mountWithSettings(undefined, [withIcon], { size: 75 });
    expect(scale()).toBe("0.75");
    const iconEl = app.renderHostItems("icon", withIcon);
    const src = iconEl.querySelector("img")?.getAttribute("src") ?? "";
    const svg = atob(src.slice("data:image/svg+xml;base64,".length));
    expect(svg).toContain('viewBox="-4 -4 32 32"');

    await act(async () => {
      await rendered!.deactivate();
    });
    rendered = null;
    expect(scale()).toBe("");
  });
});

describe("host icon placement (registerHostIcon vs registerHostBadge)", () => {
  it("renders leading icon via registerHostIcon by default and keeps badge empty", async () => {
    const app = await mountWithSettings();
    const iconEl = app.renderHostItems("icon", withIcon);
    expect(iconEl.querySelector("img")?.getAttribute("src")).toMatch(
      /^data:image\/svg\+xml;base64,/,
    );

    const badgeEl = app.renderHostItems("badge", withIcon);
    expect(badgeEl.querySelector("[data-data-view]")).toBeNull();
  });

  it("indents only hosts with an icon by default (skipEmptySlot = true)", async () => {
    const app = await mountWithSettings();
    const plainIcon = app.renderHostItems("icon", plain);
    expect(plainIcon.querySelector("[data-data-icon]")).toBeNull();
  });

  it("emits a transparent slot for hosts without an icon when skipEmptySlot is off", async () => {
    const app = await mountWithSettings(undefined, [withIcon, plain], {
      skipEmptySlot: false,
    });
    const plainIcon = app.renderHostItems("icon", plain);
    const img = plainIcon.querySelector("img");
    expect(img?.getAttribute("src")).toBe(EMPTY_SLOT_IMAGE);
  });

  it("leaves rows alone while no host has an icon", async () => {
    const app = await mountWithSettings(undefined, [plain], {
      skipEmptySlot: false,
    });
    const plainIcon = app.renderHostItems("icon", plain);
    expect(plainIcon.querySelector("[data-data-icon]")).toBeNull();
  });

  it("draws the icon via registerHostBadge when position is after", async () => {
    const app = await mountWithSettings("after");
    const iconEl = app.renderHostItems("icon", withIcon);
    expect(iconEl.querySelector("[data-data-icon]")).toBeNull();

    const badgeEl = app.renderHostItems("badge", withIcon);
    expect(badgeEl.querySelector(".lucide-database")).not.toBeNull();
  });
});
