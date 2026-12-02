import { afterEach, describe, expect, it } from "vitest";
import { act, render, screen } from "@testing-library/react";
import {
  renderWithApp,
  type RenderedPluginApp,
} from "@termix-ssh/plugin-sdk/testing";
import type { PluginManifest } from "@termix-ssh/plugin-sdk/manifest";
import * as plugin from "../../src/frontend/index";
import { TestLegacyHostBadge, pluginWithRowBadge } from "./helpers/row-badge";
import manifestJson from "../../manifest.json";
import locales from "../../locales/en.json";

const manifest = manifestJson as unknown as PluginManifest;

let rendered: RenderedPluginApp | null = null;

afterEach(async () => {
  await rendered?.deactivate();
  rendered = null;
});

type TestHost = ReturnType<typeof makeHost>;

function makeHost(settings?: Record<string, unknown>) {
  return {
    id: "1",
    name: "web-1",
    ip: "10.0.0.1",
    port: 22,
    pluginSettings: settings ? { "host-icons": settings } : {},
  };
}

function HostRowBadges({ host }: { host: TestHost }) {
  return (
    <div data-testid="row">
      <TestLegacyHostBadge host={host as never} />
    </div>
  );
}

async function renderRow(settings?: Record<string, unknown>) {
  rendered = await renderWithApp(pluginWithRowBadge, { manifest, locales });
  render(<HostRowBadges host={makeHost(settings)} />);
}

describe("host icon badge", () => {
  it("shows the chosen icon in its color", async () => {
    await renderRow({ icon: "database", color: "#22c55e" });
    const badge = screen.getByTestId("host-icon-badge");
    expect(badge.getAttribute("title")).toBe(locales.icons.database);
    const svg = badge.querySelector("svg")!;
    expect(svg.getAttribute("class")).toContain("lucide-database");
    expect(svg.getAttribute("style")).toContain("color");
  });

  it("is not shown for a host without an icon", async () => {
    await renderRow();
    expect(screen.queryByTestId("host-icon-badge")).toBeNull();
  });

  it("is not shown when the icon was cleared", async () => {
    await renderRow({ icon: "", color: "#22c55e" });
    expect(screen.queryByTestId("host-icon-badge")).toBeNull();
  });

  it("shows the fallback for an unknown icon", async () => {
    await renderRow({ icon: "gone-in-a-later-version" });
    const badge = screen.getByTestId("host-icon-badge");
    expect(badge.getAttribute("title")).toBe(locales.icons.server);
    expect(badge.querySelector("svg")!.getAttribute("class")).toContain(
      "lucide-server",
    );
  });

  it("follows the theme color when none is set", async () => {
    await renderRow({ icon: "router" });
    const svg = screen.getByTestId("host-icon-badge").querySelector("svg")!;
    expect(svg.getAttribute("style")).toBeNull();
  });

  it("is removed when the plugin is disabled", async () => {
    await renderRow({ icon: "router" });
    await rendered!.deactivate();
    rendered = null;
    expect(screen.queryByTestId("host-icon-badge")).toBeNull();
  });
});

describe("host leading icon (API 2 registerHostIcon)", () => {
  it("draws Lucide icons with corner badges inside the SVG and keeps badge empty when leading", async () => {
    const editable = makeHost({
      icon: "database",
      color: "#22c55e",
      badge: "text:P1",
      badgeColor: "#ef4444",
    });
    rendered = await renderWithApp(plugin, {
      manifest,
      locales,
      hosts: [editable],
    });
    rendered.renderSlot("shell.overlay");

    const iconEl = rendered.renderHostItems("icon", editable);
    const img = iconEl.querySelector("img");
    expect(img?.getAttribute("src")).toMatch(/^data:image\/svg\+xml;base64,/);
    expect(iconEl.querySelector("[title='Database']")).not.toBeNull();
    expect(
      rendered
        .renderHostItems("badge", editable)
        .querySelector("[data-data-view]"),
    ).toBeNull();

    await act(async () => {
      await rendered!.deactivate();
    });
    rendered = null;
  });

  it("renders brand logos and text icons as base64 SVG images in registerHostIcon", async () => {
    const plainText = makeHost({
      icon: "text:frame:K8S",
      color: "#38bdf8",
      badge: "text:R1",
    });
    const brand = {
      ...makeHost({ icon: "brand-ubuntu", color: "#e95420" }),
      id: "2",
      name: "ubuntu-1",
    };
    rendered = await renderWithApp(plugin, {
      manifest,
      locales,
      hosts: [plainText, brand],
    });

    const textEl = rendered.renderHostItems("icon", plainText);
    const textImg = textEl.querySelector("img");
    expect(textImg?.getAttribute("src")).toMatch(
      /^data:image\/svg\+xml;base64,/,
    );
    expect(
      rendered
        .renderHostItems("badge", plainText)
        .querySelector("[data-data-view]"),
    ).toBeNull();

    const brandEl = rendered.renderHostItems("icon", brand);
    const brandImg = brandEl.querySelector("img");
    expect(brandImg?.getAttribute("src")).toMatch(
      /^data:image\/svg\+xml;base64,/,
    );
    expect(brandEl.querySelector("[title='Ubuntu']")).not.toBeNull();
    expect(
      rendered
        .renderHostItems("badge", brand)
        .querySelector("[data-data-view]"),
    ).toBeNull();
  });
});
