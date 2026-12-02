import { afterEach, describe, expect, it } from "vitest";
import {
  EMPTY_SLOT_IMAGE,
  MAX_DATA_IMAGE_LENGTH,
  MAX_RASTER_CACHE,
  buildBrandIconDataUrl,
  buildHostIconValue,
  buildLucideIconDataUrl,
  buildTextIconDataUrl,
  resetRasterCache,
  resetThemeColorCache,
  scaledViewBox,
  setRasterCacheEntry,
} from "../../src/frontend/host-icon-data";
import { findIcon, parseBadge } from "../../src/frontend/icons";
import type {
  BrandIconDef,
  CustomIconDef,
  TextIconDef,
} from "../../src/frontend/icons";

const BASE64_SVG_RE = /^data:image\/svg\+xml;base64,[A-Za-z0-9+/]+=*$/;
const BASE64_PNG_RE = /^data:image\/png;base64,[A-Za-z0-9+/]+=*$/;

function decodeSvgDataUrl(url: string): string {
  const b64 = url.slice("data:image/svg+xml;base64,".length);
  const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

afterEach(() => {
  resetRasterCache();
  resetThemeColorCache();
});

describe("host-icon-data", () => {
  it("provides a valid compact transparent SVG for EMPTY_SLOT_IMAGE", () => {
    expect(EMPTY_SLOT_IMAGE).toMatch(BASE64_SVG_RE);
    expect(EMPTY_SLOT_IMAGE.length).toBeLessThan(200);
    expect(decodeSvgDataUrl(EMPTY_SLOT_IMAGE)).toContain("<svg");
  });

  it("computes centered scaled viewBox for 50-100% icon sizes", () => {
    expect(scaledViewBox(1)).toBe("0 0 24 24");
    expect(scaledViewBox(0.75)).toBe("-4 -4 32 32");
    expect(scaledViewBox(0.5)).toBe("-12 -12 48 48");
    expect(scaledViewBox(0.1)).toBe("-12 -12 48 48");
    expect(scaledViewBox(1.5)).toBe("0 0 24 24");
  });

  it("serializes Lucide icons as base64 SVG with color, corner badge, and scale", () => {
    const icon = findIcon("database")!;
    const value = buildHostIconValue(
      {
        icon,
        known: true,
        color: "#22c55e",
        badge: parseBadge("text:P1"),
        badgeColor: "#ef4444",
      },
      "Database",
      "#888888",
      0.75,
    );
    expect(value).toMatchObject({ shape: "icon", tooltip: "Database" });
    const image = (value as { image?: string }).image!;
    expect(image).toMatch(BASE64_SVG_RE);
    const svg = decodeSvgDataUrl(image);
    expect(svg).toContain('viewBox="-4 -4 32 32"');
    expect(svg).toContain('stroke="#22c55e"');
    expect(svg).toContain('mask="url(#cut)"');
    expect(svg).toContain(">P1<");
  });

  it("returns null from buildLucideIconDataUrl for unknown Lucide names", () => {
    expect(buildLucideIconDataUrl("NotAnIcon", null, "#888888")).toBeNull();
  });

  it("serializes brand logos as base64 SVG with chosen color and corner badge", () => {
    const ubuntu = findIcon("brand-ubuntu") as BrandIconDef;
    const badge = parseBadge("text:P1")!;
    const url = buildBrandIconDataUrl(
      ubuntu,
      "#e95420",
      "#888888",
      badge,
      "#22c55e",
      0.8,
    );
    expect(url).toMatch(BASE64_SVG_RE);
    expect(url.length).toBeLessThan(MAX_DATA_IMAGE_LENGTH);
    const svg = decodeSvgDataUrl(url);
    expect(svg).toContain('viewBox="-3 -3 30 30"');
    expect(svg).toContain('fill="#e95420"');
    expect(svg).toContain('mask="url(#cut)"');
    expect(svg).toContain(">P1<");
  });

  it("serializes text icons across all 3 styles including 4 characters and Unicode", () => {
    for (const id of [
      "text:frame:K8S",
      "text:plate:PROD",
      "text:plain:БД",
    ] as const) {
      const def = findIcon(id) as TextIconDef;
      const url = buildTextIconDataUrl(def, null, "#aaaaaa");
      expect(url).toMatch(BASE64_SVG_RE);
      const svg = decodeSvgDataUrl(url);
      expect(svg).toContain(def.text);
      expect(svg).toContain("#aaaaaa");
    }
  });

  it("passes small untinted uploaded PNG and SVG straight through at 100% scale", () => {
    const pngIcon: CustomIconDef = {
      id: "custom:11111111-1111-4111-8111-111111111111",
      custom: true,
      name: "Logo",
      kind: "png",
      data: "iVBORw0KGgo=",
      tint: false,
      canEdit: true,
      pending: false,
    };
    const pngVal = buildHostIconValue(
      { icon: pngIcon, known: true, color: null },
      "Logo",
      "#888888",
    );
    expect(pngVal).toMatchObject({
      shape: "icon",
      tooltip: "Logo",
    });
    expect((pngVal as { image?: string }).image).toMatch(BASE64_PNG_RE);

    const svgIcon: CustomIconDef = {
      id: "custom:22222222-2222-4222-8222-222222222222",
      custom: true,
      name: "Vector",
      kind: "svg",
      data: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/></svg>',
      tint: false,
      canEdit: true,
      pending: false,
    };
    const svgVal = buildHostIconValue(
      { icon: svgIcon, known: true, color: null },
      "Vector",
      "#888888",
    );
    expect((svgVal as { image?: string }).image).toMatch(BASE64_SVG_RE);
  });

  it("returns null for pending custom icons", () => {
    const pending: CustomIconDef = {
      id: "custom:33333333-3333-4333-8333-333333333333",
      custom: true,
      name: "",
      kind: "svg",
      data: "",
      tint: false,
      canEdit: false,
      pending: true,
    };
    expect(
      buildHostIconValue(
        { icon: pending, known: true, color: null },
        "",
        "#888888",
      ),
    ).toBeNull();
  });

  it("evicts oldest raster cache entries past MAX_RASTER_CACHE", () => {
    const svgIcon: CustomIconDef = {
      id: "custom:44444444-4444-4444-8444-444444444444",
      custom: true,
      name: "Tinted",
      kind: "svg",
      data: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M1 1h22v22H1z"/></svg>',
      tint: true,
      canEdit: true,
      pending: false,
    };
    const firstKey = `${svgIcon.id}|svg|${svgIcon.data.length}|#111111|||#888888|1.00`;
    setRasterCacheEntry(firstKey, "data:image/png;base64,FIRST");
    for (let i = 0; i < MAX_RASTER_CACHE; i++) {
      setRasterCacheEntry(`extra-${i}`, `data:image/png;base64,${i}`);
    }
    const result = buildHostIconValue(
      { icon: svgIcon, known: true, color: "#111111" },
      "Tinted",
      "#888888",
    ) as { image?: string };
    // The evicted entry is no longer served from cache; fallback raw SVG is used until rasterized.
    expect(result.image).not.toBe("data:image/png;base64,FIRST");
    expect(result.image).toMatch(BASE64_SVG_RE);
  });
});
