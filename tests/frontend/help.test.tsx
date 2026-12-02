import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import {
  renderWithApp,
  type RenderedPluginApp,
} from "@termix-ssh/plugin-sdk/testing";
import type { PluginManifest } from "@termix-ssh/plugin-sdk/manifest";
import * as plugin from "../../src/frontend/index";
import { HELP_LINES } from "../../src/frontend/help";
import manifestJson from "../../manifest.json";
import locales from "../../locales/en.json";
import ru from "../../locales/translated/ru_RU.json";

const manifest = manifestJson as unknown as PluginManifest;

let rendered: RenderedPluginApp | null = null;

afterEach(async () => {
  cleanup();
  await rendered?.deactivate();
  rendered = null;
});

async function renderHelp() {
  rendered = await renderWithApp(plugin, { manifest, locales });
  rendered.renderSettingsComponent("icon-help", {
    pluginId: manifest.id,
    values: {},
    setValue: vi.fn(),
    running: true,
  });
  return screen.getByRole("button", { name: locales.settings.user.help.label });
}

const memo = () => screen.queryByTestId("help-memo");

describe("Priority order help", () => {
  it("is the first user setting, a custom one", () => {
    const user = manifest.contributes?.settings?.user ?? [];
    expect(user[0]).toMatchObject({
      key: "help",
      type: "custom",
      component: "icon-help",
    });
  });

  it("shows the button closed with an info icon and ignores hover", async () => {
    const button = await renderHelp();
    expect(button.querySelector("svg")).toBeTruthy();
    expect(memo()).toBeNull();
    fireEvent.mouseEnter(button);
    expect(memo()).toBeNull();
  });

  it("opens a compact dialog on click with all three lines and closes on Escape", async () => {
    const button = await renderHelp();
    fireEvent.click(button);
    const dialog = await screen.findByTestId("help-memo");
    const items = Array.from(dialog.querySelectorAll("li"));
    expect(items.map((item) => item.textContent)).toEqual(
      HELP_LINES.map((line) => locales.settings.user.help[line]),
    );
    expect(items).toHaveLength(3);

    fireEvent.keyDown(dialog, { key: "Escape" });
    await waitFor(() => expect(memo()).toBeNull());
  });

  it("has the same keys in Russian", () => {
    expect(Object.keys(ru.settings.user.help).sort()).toEqual(
      ["label", ...HELP_LINES].sort(),
    );
  });
});
