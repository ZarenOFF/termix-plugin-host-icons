import { useSyncExternalStore } from "react";
import type { DataValue } from "@termix-ssh/plugin-sdk/frontend";
import { textWidth } from "./HostIcon";
import { contrastOn } from "./LayeredIcon";
import {
  isBrandIcon,
  isCustomIcon,
  isTextIcon,
  type BadgeDef,
  type BrandIconDef,
  type CustomIconDef,
  type ResolvedHostIcon,
  type TextIconDef,
} from "./icons";
import { LUCIDE_SVG_INNER } from "./lucide.generated";

/** Matches Termix's MAX_IMAGE limit on DataValue(shape: "icon").image. */
export const MAX_DATA_IMAGE_LENGTH = 64 * 1024;

const DEFAULT_THEME_COLOR = "#888888";
const FRAMED_SIZE = [0, 14, 11.5, 8.5, 7];
const PLAIN_SIZE = [0, 20, 15, 11, 8.5];
const CHIP = { cx: 16.75, cy: 16.75, r: 7.25, hole: 8.25 };
const DOT = { cx: 18, cy: 18, r: 5.5, hole: 6.5 };
const CHIP_FONT = [0, 14, 10];
const CHIP_TEXT_ROOM = [0, 9, 11.5];
const LABEL_DY = "0.36em";
const RASTER_SIZE = 64;
export const MAX_RASTER_CACHE = 256;

export function utf8ToBase64(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export function svgToDataUrl(svg: string): string {
  return `data:image/svg+xml;base64,${utf8ToBase64(svg)}`;
}

/** Transparent 24x24 SVG used to reserve a leading icon slot for alignment. */
export const EMPTY_SLOT_IMAGE = svgToDataUrl(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"/>',
);

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/**
 * Computes an SVG viewBox that scales the 24x24 icon centered inside
 * Termix's leading icon slot (scale in [0.5, 1]).
 */
export function scaledViewBox(scale: number): string {
  const clamped = Math.min(1, Math.max(0.5, scale));
  if (clamped >= 0.999) return "0 0 24 24";
  const box = +(24 / clamped).toFixed(2);
  const offset = +((24 - box) / 2).toFixed(2);
  return `${offset} ${offset} ${box} ${box}`;
}

function readThemeIconColor(): string {
  if (typeof document === "undefined" || typeof getComputedStyle !== "function")
    return DEFAULT_THEME_COLOR;
  const root = document.documentElement;
  const raw = getComputedStyle(root)
    .getPropertyValue("--muted-foreground")
    .trim();
  if (!raw) return DEFAULT_THEME_COLOR;
  if (/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(raw)) return raw;
  const body = document.body;
  if (!body) return raw;
  const probe = document.createElement("span");
  probe.style.color = "var(--muted-foreground)";
  probe.style.display = "none";
  body.appendChild(probe);
  const resolved = getComputedStyle(probe).color.trim();
  body.removeChild(probe);
  return resolved || raw;
}

let cachedThemeColor = DEFAULT_THEME_COLOR;
let themeInitialized = false;
const themeListeners = new Set<() => void>();
let themeObserver: MutationObserver | null = null;

function refreshThemeColor() {
  const next = readThemeIconColor();
  if (next === cachedThemeColor) return;
  cachedThemeColor = next;
  for (const listener of themeListeners) listener();
}

function subscribeThemeColor(listener: () => void): () => void {
  if (!themeInitialized || themeListeners.size === 0) {
    themeInitialized = true;
    cachedThemeColor = readThemeIconColor();
  }
  themeListeners.add(listener);
  if (
    !themeObserver &&
    typeof MutationObserver !== "undefined" &&
    typeof document !== "undefined"
  ) {
    themeObserver = new MutationObserver(refreshThemeColor);
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class", "style", "data-theme"],
    });
  }
  return () => {
    themeListeners.delete(listener);
    if (themeListeners.size === 0 && themeObserver) {
      themeObserver.disconnect();
      themeObserver = null;
    }
  };
}

function getThemeColorSnapshot(): string {
  if (!themeInitialized) {
    themeInitialized = true;
    cachedThemeColor = readThemeIconColor();
  }
  return cachedThemeColor;
}

/**
 * Tracks the resolved `--muted-foreground` color so inline SVG data URLs
 * match the active light/dark theme (standalone `<img>` SVGs cannot inherit
 * `currentColor` from the host page).
 */
export function useThemeIconColor(): string {
  return useSyncExternalStore(
    subscribeThemeColor,
    getThemeColorSnapshot,
    () => DEFAULT_THEME_COLOR,
  );
}

/** Resets theme color cache and observer (for plugin dispose / tests). */
export function resetThemeColorCache(): void {
  if (themeObserver) {
    themeObserver.disconnect();
    themeObserver = null;
  }
  themeInitialized = false;
  cachedThemeColor = DEFAULT_THEME_COLOR;
}

function cornerBadgeSvg(
  badge: BadgeDef,
  badgeColor: string | undefined,
  themeColor: string,
): { maskDef: string; chipMarkup: string } {
  const geom = badge.kind === "dot" ? DOT : CHIP;
  const maskDef = `<mask id="cut"><rect width="24" height="24" fill="#fff"/><circle cx="${geom.cx}" cy="${geom.cy}" r="${geom.hole}" fill="#000"/></mask>`;
  const knockout = !badgeColor;
  const ink = knockout ? "#000" : contrastOn(badgeColor);
  let label = "";
  if (badge.kind === "text") {
    const count = Math.min([...badge.text].length, CHIP_FONT.length - 1);
    const fontSize = CHIP_FONT[count]!;
    const room = CHIP_TEXT_ROOM[count]!;
    const wide = textWidth(badge.text, fontSize) > room;
    const textLengthAttr = wide
      ? ` textLength="${room}" lengthAdjust="spacingAndGlyphs"`
      : "";
    label = `<text x="${geom.cx}" y="${geom.cy}" dy="${LABEL_DY}" text-anchor="middle" fill="${ink}" font-size="${fontSize}"${textLengthAttr} font-weight="700" font-family="ui-sans-serif, system-ui, sans-serif">${escapeXml(badge.text)}</text>`;
  }
  if (knockout && label) {
    const chipMarkup =
      `<mask id="chip"><rect width="24" height="24" fill="#fff"/>${label}</mask>` +
      `<circle cx="${geom.cx}" cy="${geom.cy}" r="${geom.r}" fill="${escapeXml(themeColor)}" mask="url(#chip)"/>`;
    return { maskDef, chipMarkup };
  }
  const fill = escapeXml(badgeColor ?? themeColor);
  return {
    maskDef,
    chipMarkup: `<circle cx="${geom.cx}" cy="${geom.cy}" r="${geom.r}" fill="${fill}"/>${label}`,
  };
}

function wrapWithBadge(
  artMarkup: string,
  badge: BadgeDef | undefined,
  badgeColor: string | undefined,
  themeColor: string,
  scale = 1,
): string {
  const viewBox = scaledViewBox(scale);
  if (!badge) {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" width="24" height="24">${artMarkup}</svg>`;
  }
  const { maskDef, chipMarkup } = cornerBadgeSvg(badge, badgeColor, themeColor);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" width="24" height="24"><defs>${maskDef}</defs><g mask="url(#cut)">${artMarkup}</g>${chipMarkup}</svg>`;
}

/** Serializes a Lucide icon (and optional corner badge) to an SVG data URL. */
export function buildLucideIconDataUrl(
  lucideName: string,
  color: string | null,
  themeColor: string,
  badge?: BadgeDef,
  badgeColor?: string,
  scale = 1,
): string | null {
  const inner = LUCIDE_SVG_INNER[lucideName];
  if (!inner) return null;
  const ink = escapeXml(color ?? themeColor);
  const art = `<g fill="none" stroke="${ink}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${inner}</g>`;
  return svgToDataUrl(wrapWithBadge(art, badge, badgeColor, themeColor, scale));
}

/** Serializes a brand icon (and optional corner badge) to an SVG data URL. */
export function buildBrandIconDataUrl(
  icon: BrandIconDef,
  color: string | null,
  themeColor: string,
  badge?: BadgeDef,
  badgeColor?: string,
  scale = 1,
): string {
  const ink = escapeXml(color ?? themeColor);
  const path = icon.stroke
    ? `<path d="${escapeXml(icon.d)}" fill="none" stroke="${ink}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`
    : `<path d="${escapeXml(icon.d)}" fill="${ink}"/>`;
  return svgToDataUrl(
    wrapWithBadge(path, badge, badgeColor, themeColor, scale),
  );
}

/** Serializes a text icon (and optional corner badge) to an SVG data URL. */
export function buildTextIconDataUrl(
  icon: TextIconDef,
  color: string | null,
  themeColor: string,
  badge?: BadgeDef,
  badgeColor?: string,
  scale = 1,
): string {
  const ink = escapeXml(color ?? themeColor);
  const count = [...icon.text].length;
  const plain = icon.style === "plain";
  const fontSize = (plain ? PLAIN_SIZE : FRAMED_SIZE)[count] ?? 8.5;
  const room = plain ? 22 : 17;
  const width = textWidth(icon.text, fontSize);
  const textLengthAttr =
    width > room ? ` textLength="${room}" lengthAdjust="spacingAndGlyphs"` : "";
  const label = (fill: string) =>
    `<text x="12" y="12" dy="${LABEL_DY}" text-anchor="middle" fill="${fill}" font-size="${fontSize}"${textLengthAttr} font-weight="700" font-family="ui-sans-serif, system-ui, sans-serif">${escapeXml(icon.text)}</text>`;

  let art = "";
  if (icon.style === "frame") {
    art =
      `<rect x="1.5" y="1.5" width="21" height="21" rx="5" fill="none" stroke="${ink}" stroke-width="2"/>` +
      label(ink);
  } else if (icon.style === "plate") {
    art =
      `<mask id="plate"><rect width="24" height="24" fill="#fff"/>${label("#000")}</mask>` +
      `<rect x="1" y="1" width="22" height="22" rx="5" fill="${ink}" mask="url(#plate)"/>`;
  } else {
    art = label(ink);
  }
  return svgToDataUrl(wrapWithBadge(art, badge, badgeColor, themeColor, scale));
}

// Asynchronous canvas rasterizer for uploaded icons that exceed 64 KB,
// need color tinting, are scaled below 100%, or carry a corner badge.
const rasterCache = new Map<string, string>();
const rasterPending = new Set<string>();
const rasterListeners = new Set<() => void>();
let rasterVersion = 0;

function emitRasterUpdate() {
  rasterVersion += 1;
  for (const listener of rasterListeners) listener();
}

function subscribeRaster(listener: () => void): () => void {
  rasterListeners.add(listener);
  return () => rasterListeners.delete(listener);
}

/** Subscribes to completed canvas rasterizations for custom uploaded icons. */
export function useRasterizedIcons(): number {
  return useSyncExternalStore(
    subscribeRaster,
    () => rasterVersion,
    () => 0,
  );
}

/** Clears the in-memory raster cache (for plugin dispose / tests). */
export function resetRasterCache(): void {
  rasterCache.clear();
  rasterPending.clear();
  rasterVersion = 0;
}

/** Stores a rasterized icon URL while keeping the cache bounded. */
export function setRasterCacheEntry(key: string, value: string): void {
  if (!rasterCache.has(key) && rasterCache.size >= MAX_RASTER_CACHE) {
    const oldest = rasterCache.keys().next().value;
    if (oldest !== undefined) rasterCache.delete(oldest);
  }
  rasterCache.set(key, value);
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("image load failed"));
    img.src = src;
  });
}

function drawRasterizedCustomIcon(
  key: string,
  sourceUrl: string,
  tintColor: string | null,
  badge: BadgeDef | undefined,
  badgeColor: string | undefined,
  themeColor: string,
  scale: number,
) {
  if (
    rasterCache.has(key) ||
    rasterPending.has(key) ||
    typeof document === "undefined" ||
    typeof Image === "undefined"
  ) {
    return;
  }
  rasterPending.add(key);
  void (async () => {
    try {
      const img = await loadImage(sourceUrl);
      const canvas = document.createElement("canvas");
      canvas.width = RASTER_SIZE;
      canvas.height = RASTER_SIZE;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      const clamped = Math.min(1, Math.max(0.5, scale));
      const box = RASTER_SIZE * clamped;
      const boxOrigin = (RASTER_SIZE - box) / 2;

      // Preserve aspect ratio within the scaled icon box.
      const naturalW = img.naturalWidth || RASTER_SIZE;
      const naturalH = img.naturalHeight || RASTER_SIZE;
      const fit = Math.min(box / naturalW, box / naturalH);
      const drawW = naturalW * fit;
      const drawH = naturalH * fit;
      const dx = (RASTER_SIZE - drawW) / 2;
      const dy = (RASTER_SIZE - drawH) / 2;
      ctx.drawImage(img, dx, dy, drawW, drawH);

      if (tintColor) {
        ctx.globalCompositeOperation = "source-in";
        ctx.fillStyle = tintColor;
        ctx.fillRect(0, 0, RASTER_SIZE, RASTER_SIZE);
        ctx.globalCompositeOperation = "source-over";
      }

      if (badge) {
        const unit = box / 24;
        const geom = badge.kind === "dot" ? DOT : CHIP;
        ctx.globalCompositeOperation = "destination-out";
        ctx.beginPath();
        ctx.arc(
          boxOrigin + geom.cx * unit,
          boxOrigin + geom.cy * unit,
          geom.hole * unit,
          0,
          Math.PI * 2,
        );
        ctx.fill();
        ctx.globalCompositeOperation = "source-over";

        const overlaySvg = svgToDataUrl(
          `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24">${cornerBadgeSvg(badge, badgeColor, themeColor).chipMarkup}</svg>`,
        );
        const overlayImg = await loadImage(overlaySvg);
        ctx.drawImage(overlayImg, boxOrigin, boxOrigin, box, box);
      }

      const out = canvas.toDataURL("image/png");
      if (out.length <= MAX_DATA_IMAGE_LENGTH) {
        setRasterCacheEntry(key, out);
        emitRasterUpdate();
      }
    } catch {
      // Canvas or image decoding unavailable (e.g. headless/jsdom).
    } finally {
      rasterPending.delete(key);
    }
  })();
}

function customBase64Url(icon: CustomIconDef): string {
  if (icon.kind === "png") return `data:image/png;base64,${icon.data}`;
  return svgToDataUrl(icon.data);
}

/**
 * Converts a resolved host icon into a Termix 26.12+ `shape: "icon"`
 * DataValue for `registerHostIcon`. All icon kinds serialize to SVG/PNG data
 * URLs so Lucide, brand, text, and uploaded icons share the same visual scale
 * and corner-badge knockout rendering.
 */
export function buildHostIconValue(
  resolved: ResolvedHostIcon,
  label: string,
  themeColor: string,
  scale = 1,
): DataValue | null {
  const { icon, color, badge, badgeColor } = resolved;
  const clampedScale = Math.min(1, Math.max(0.5, scale));

  if (isCustomIcon(icon)) {
    if (icon.pending) return null;
    const rawUrl = customBase64Url(icon);
    const tinted = icon.tint || Boolean(color);
    const needsTransform =
      tinted ||
      Boolean(badge) ||
      clampedScale < 0.999 ||
      rawUrl.length > MAX_DATA_IMAGE_LENGTH;
    if (!needsTransform) {
      return { shape: "icon", image: rawUrl, tooltip: label };
    }
    const tintColor = tinted ? (color ?? themeColor) : null;
    const key = [
      icon.id,
      icon.kind,
      icon.data.length,
      tintColor ?? "",
      badge?.id ?? "",
      badgeColor ?? "",
      themeColor,
      clampedScale.toFixed(2),
    ].join("|");
    const cached = rasterCache.get(key);
    if (cached) {
      return { shape: "icon", image: cached, tooltip: label };
    }
    drawRasterizedCustomIcon(
      key,
      rawUrl,
      tintColor,
      badge,
      badgeColor,
      themeColor,
      clampedScale,
    );
    if (rawUrl.length <= MAX_DATA_IMAGE_LENGTH) {
      return {
        shape: "icon",
        image: rawUrl,
        tooltip: label,
        ...(badge?.kind === "dot"
          ? {
              corner: badgeColor
                ? { color: badgeColor }
                : { tone: "default" as const },
            }
          : {}),
      };
    }
    return null;
  }

  if (isTextIcon(icon)) {
    const image = buildTextIconDataUrl(
      icon,
      color,
      themeColor,
      badge,
      badgeColor,
      clampedScale,
    );
    return image.length <= MAX_DATA_IMAGE_LENGTH
      ? { shape: "icon", image, tooltip: label }
      : {
          shape: "icon",
          text: [...icon.text].slice(0, 3).join(""),
          ...(color ? { color } : {}),
          tooltip: label,
        };
  }

  if (isBrandIcon(icon)) {
    const image = buildBrandIconDataUrl(
      icon,
      color,
      themeColor,
      badge,
      badgeColor,
      clampedScale,
    );
    return image.length <= MAX_DATA_IMAGE_LENGTH
      ? { shape: "icon", image, tooltip: label }
      : {
          shape: "icon",
          icon: "Server",
          ...(color ? { color } : {}),
          tooltip: label,
        };
  }

  const lucideImage = buildLucideIconDataUrl(
    icon.lucide,
    color,
    themeColor,
    badge,
    badgeColor,
    clampedScale,
  );
  if (lucideImage && lucideImage.length <= MAX_DATA_IMAGE_LENGTH) {
    return { shape: "icon", image: lucideImage, tooltip: label };
  }

  return {
    shape: "icon",
    icon: icon.lucide,
    ...(color ? { color } : {}),
    tooltip: label,
    ...(badge?.kind === "dot"
      ? {
          corner: badgeColor
            ? { color: badgeColor }
            : { tone: "default" as const },
        }
      : {}),
  };
}
