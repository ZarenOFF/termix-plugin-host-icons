import { afterEach, describe, expect, it } from "vitest";
import { renderWithApp } from "@termix-ssh/plugin-sdk/testing";
import type { PluginManifest } from "@termix-ssh/plugin-sdk/manifest";
import * as plugin from "../../src/frontend/index";
import manifestJson from "../../manifest.json";
import locales from "../../locales/en.json";

const manifest = manifestJson as unknown as PluginManifest;

afterEach(() => {
  document.documentElement.style.removeProperty("--muted-foreground");
});

// Disable then enable runs activate again on the same module, with no reload.
describe("disable then enable", () => {
  it("registers everything again on the same module", async () => {
    const first = await renderWithApp(plugin, { manifest, locales });
    const registered = {
      components: first.registered.settingsComponents().sort(),
      overlay: first.registered.slot("shell.overlay").sort(),
    };
    await first.deactivate();

    const second = await renderWithApp(plugin, { manifest, locales });
    expect(second.registered.settingsComponents().sort()).toEqual(
      registered.components,
    );
    expect(second.registered.slot("shell.overlay").sort()).toEqual(
      registered.overlay,
    );
    expect(registered.components.length).toBeGreaterThan(0);
    await second.deactivate();
  });

  it("refreshes cached theme color after deactivate and re-enable", async () => {
    const host = {
      id: "1",
      name: "db-1",
      ip: "10.0.0.1",
      port: 22,
      pluginSettings: { "host-icons": { icon: "database" } },
    };
    document.documentElement.style.setProperty("--muted-foreground", "#112233");
    const first = await renderWithApp(plugin, {
      manifest,
      locales,
      hosts: [host],
    });
    const firstSrc = first
      .renderHostItems("icon", host)
      .querySelector("img")!
      .getAttribute("src")!;
    expect(atob(firstSrc.slice("data:image/svg+xml;base64,".length))).toContain(
      "#112233",
    );
    await first.deactivate();

    document.documentElement.style.setProperty("--muted-foreground", "#445566");
    const second = await renderWithApp(plugin, {
      manifest,
      locales,
      hosts: [host],
    });
    const secondSrc = second
      .renderHostItems("icon", host)
      .querySelector("img")!
      .getAttribute("src")!;
    expect(
      atob(secondSrc.slice("data:image/svg+xml;base64,".length)),
    ).toContain("#445566");
    await second.deactivate();
  });
});
