import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import {
  checkFrameApp,
  checkFrameViews,
  renderWithApp,
  type RenderedPluginApp,
} from "@termix-ssh/plugin-sdk/testing";
import type { PluginManifest } from "@termix-ssh/plugin-sdk/manifest";
import type {
  PluginApiClient,
  TermixApp,
} from "@termix-ssh/plugin-sdk/frontend";
import * as plugin from "../../src/frontend/index";
import { OVERLAY_FRAME_ATTRIBUTE } from "../../src/frontend/frame-bridge";
import { HELP_LINES } from "../../src/frontend/help";
import { library } from "../../src/frontend/library";
import { BASE_PROPERTY } from "../../src/frontend/preferences";
import { usedIcons, usedTextIcons } from "../../src/frontend/used-text";
import manifestJson from "../../manifest.json";
import locales from "../../locales/en.json";

const manifest = manifestJson as unknown as PluginManifest;

const ICON_ID = "11111111-1111-4111-8111-111111111111";
const SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M1 1h22v22H1z"/></svg>`;

const sampleHost = {
  id: "1",
  name: "db-1",
  ip: "10.0.0.1",
  port: 22,
  tags: ["prod"],
  pluginSettings: { "host-icons": { icon: "text:frame:DB" } },
};

let rendered: RenderedPluginApp | null = null;

afterEach(async () => {
  cleanup();
  await rendered?.deactivate();
  rendered = null;
  library.reset();
  usedIcons.reset();
  usedTextIcons.reset();
  document.documentElement.style.removeProperty(BASE_PROPERTY);
  document.documentElement.removeAttribute(OVERLAY_FRAME_ATTRIBUTE);
});

async function setupViewFrame(
  api: PluginApiClient,
  permissions: string[] = ["host-icons.upload"],
) {
  rendered = await renderWithApp(plugin, {
    manifest,
    locales,
    hosts: [sampleHost],
    permissions,
    api,
  });
  rendered.renderSlot("shell.overlay");

  const viewApp: TermixApp = Object.assign(Object.create(rendered.app), {
    frame: { role: "view" as const, available: true as const },
    invokeAction: (id: string, ...args: unknown[]) =>
      rendered!.app.invokeAction(id, ...args),
    onDispose: (dispose: () => void) => rendered!.app.onDispose(dispose),
  });
  await plugin.activate(viewApp);
  return rendered;
}

describe("API 2 frame compatibility", () => {
  it("passes checkFrameApp with no problems", async () => {
    const { problems, registrations } = await checkFrameApp(plugin, {
      manifest: manifest as unknown as Record<string, unknown>,
    });
    expect(problems).toEqual([]);
    expect(registrations.some((entry) => entry.kind === "hostIcon")).toBe(true);
    expect(registrations.some((entry) => entry.kind === "hostBadge")).toBe(
      true,
    );
  });

  it("passes checkFrameViews with no refused core requests or view errors", async () => {
    const {
      refused,
      errors,
      rendered: views,
    } = await checkFrameViews(plugin, {
      manifest: manifest as unknown as Record<string, unknown>,
      hosts: [sampleHost],
      permissions: ["host-icons.upload"],
      locales,
      respond: (method, path) =>
        method === "GET" && path.endsWith("/icons") ? { icons: [] } : {},
    });
    expect(refused).toEqual([]);
    expect(errors).toEqual([]);
    expect(views.length).toBeGreaterThan(0);
  });
});

describe("view-frame bridge", () => {
  it("bootstraps library once, collects used icons, and applies scale in a view frame", async () => {
    const get = vi.fn(async () => ({
      data: {
        icons: [
          {
            id: ICON_ID,
            name: "Logo",
            kind: "svg",
            data: SVG,
            tint: false,
            canEdit: true,
          },
        ],
      },
    }));
    const api = { get } as unknown as PluginApiClient;
    rendered = await renderWithApp(
      {
        activate: (app) =>
          plugin.activate(
            Object.assign(Object.create(app), {
              frame: { role: "view" as const, available: true as const },
            }),
          ),
      },
      {
        manifest,
        locales,
        hosts: [sampleHost],
        permissions: ["host-icons.upload"],
        api,
      },
    );

    rendered.renderSettingsComponent("icon-picker", {
      pluginId: manifest.id,
      values: {},
      setValue: vi.fn(),
      running: true,
    });
    rendered.renderSettingsComponent("icon-color", {
      pluginId: manifest.id,
      values: {},
      setValue: vi.fn(),
      running: true,
    });

    await waitFor(() => expect(library.get().loaded).toBe(true));
    expect(get).toHaveBeenCalledTimes(1);
    expect(usedIcons.get()).toContain("text:frame:DB");
    expect(usedTextIcons.get()).toContain("text:frame:DB");
    expect(document.documentElement.style.getPropertyValue(BASE_PROPERTY)).toBe(
      "1.375rem",
    );
  });

  it("opens ManageDialog in shell.overlay from LibraryField in a view frame", async () => {
    const get = vi.fn(async () => ({
      data: {
        icons: [
          {
            id: ICON_ID,
            name: "Logo",
            kind: "svg",
            data: SVG,
            tint: false,
            canEdit: true,
          },
        ],
      },
    }));
    const api = { get } as unknown as PluginApiClient;
    const app = await setupViewFrame(api);

    app.renderSettingsComponent("icon-library", {
      pluginId: manifest.id,
      values: {},
      setValue: vi.fn(),
      running: true,
    });

    fireEvent.click(
      screen.getByRole("button", { name: locales.custom.manageSettings }),
    );
    const dialog = await screen.findByTestId("manage-dialog");
    expect(within(dialog).getByText(locales.custom.manageTitle)).toBeTruthy();

    fireEvent.click(
      within(dialog).getByRole("button", { name: locales.custom.done }),
    );
    await waitFor(() =>
      expect(screen.queryByTestId("manage-dialog")).toBeNull(),
    );
  });

  it("opens RuleLookDialog in shell.overlay from RulesField in a view frame and writes changes back", async () => {
    const api = {
      get: vi.fn(async () => ({ data: { icons: [] } })),
    } as unknown as PluginApiClient;
    const app = await setupViewFrame(api);
    const setValue = vi.fn();

    app.renderSettingsComponent("icon-rules", {
      pluginId: manifest.id,
      values: {
        rules: [
          {
            match: "tag",
            value: "prod",
            icon: "",
            color: "",
            badge: "",
            badgeColor: "",
            override: false,
          },
        ],
      },
      setValue,
      running: true,
    });

    fireEvent.click(screen.getByTestId("rule-look"));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(
      within(dialog).getByRole("button", { name: locales.icons.router }),
    );
    fireEvent.click(
      within(dialog).getByRole("button", { name: locales.dialog.save }),
    );

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(setValue).toHaveBeenCalledWith("rules", [
      expect.objectContaining({ match: "tag", value: "prod", icon: "router" }),
    ]);
  });

  it("opens HelpDialog in shell.overlay from HelpField in a view frame", async () => {
    const api = {
      get: vi.fn(async () => ({ data: { icons: [] } })),
    } as unknown as PluginApiClient;
    const app = await setupViewFrame(api);

    app.renderSettingsComponent("icon-help", {
      pluginId: manifest.id,
      values: {},
      setValue: vi.fn(),
      running: true,
    });

    fireEvent.click(
      screen.getByRole("button", { name: locales.settings.user.help.label }),
    );
    const dialog = await screen.findByTestId("help-memo");
    const items = Array.from(dialog.querySelectorAll("li"));
    expect(items.map((item) => item.textContent)).toEqual(
      HELP_LINES.map((line) => locales.settings.user.help[line]),
    );

    fireEvent.keyDown(dialog, { key: "Escape" });
    await waitFor(() => expect(screen.queryByTestId("help-memo")).toBeNull());
  });

  it("syncs BadgeField disclosure state with BadgeColorField across view frames", async () => {
    const api = {
      get: vi.fn(async () => ({ data: { icons: [] } })),
    } as unknown as PluginApiClient;
    const app = await setupViewFrame(api);
    const props = {
      pluginId: manifest.id,
      values: {},
      setValue: vi.fn(),
      running: true,
    };

    const badge = app.renderSettingsComponent("icon-badge", props);
    app.renderSettingsComponent("icon-badge-color", props);

    const wrapper = () => screen.getByTestId("badge-color-field");
    expect(wrapper().getAttribute("data-open")).toBe("false");

    const toggle = within(badge).getByRole("button", {
      name: locales.dialog.badge.replace(
        "{{summary}}",
        locales.layers.badgeNone,
      ),
    });
    fireEvent.click(toggle);
    await waitFor(() =>
      expect(wrapper().getAttribute("data-open")).toBe("true"),
    );

    fireEvent.click(toggle);
    await waitFor(() =>
      expect(wrapper().getAttribute("data-open")).toBe("false"),
    );
  });

  it("keeps BadgeColorField open when mounted before BadgeField in a view frame", async () => {
    const api = {
      get: vi.fn(async () => ({ data: { icons: [] } })),
    } as unknown as PluginApiClient;
    const app = await setupViewFrame(api);
    const props = {
      pluginId: manifest.id,
      values: { badge: "dot" },
      setValue: vi.fn(),
      running: true,
    };

    app.renderSettingsComponent("icon-badge-color", props);
    expect(
      screen.getByTestId("badge-color-field").getAttribute("data-open"),
    ).toBe("true");
    app.renderSettingsComponent("icon-badge", props);
    await waitFor(() =>
      expect(
        screen.getByTestId("badge-color-field").getAttribute("data-open"),
      ).toBe("true"),
    );
  });

  it("marks the background overlay frame transparent and prevents dialog resize transitions", async () => {
    const css = readFileSync(resolve("src/frontend/host-icons.css"), "utf8");
    rendered = await renderWithApp(
      {
        activate: (app) =>
          plugin.activate(
            Object.assign(Object.create(app), {
              frame: { role: "background" as const, available: true as const },
            }),
          ),
      },
      { manifest, locales },
    );

    expect(document.documentElement.hasAttribute(OVERLAY_FRAME_ATTRIBUTE)).toBe(
      true,
    );
    expect(css).toContain(`html[${OVERLAY_FRAME_ATTRIBUTE}]`);
    expect(css).toContain("transition: none");
    expect(css).toContain("min(32rem, calc(100% - 2rem))");

    await rendered.deactivate();
    rendered = null;
    expect(document.documentElement.hasAttribute(OVERLAY_FRAME_ATTRIBUTE)).toBe(
      false,
    );
  });
});
