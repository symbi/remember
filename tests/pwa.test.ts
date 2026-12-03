import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * P6 guards: the manifest is valid and complete, the HTML entry links
 * it with the install metadata, and the service worker implements the
 * documented versioned-cache strategy (network-first navigations,
 * old-cache cleanup, bounded asset caching, no localStorage access).
 */

interface ManifestIcon {
  src: string;
  sizes: string;
  type: string;
  purpose?: string;
}
interface Manifest {
  name: string;
  short_name: string;
  start_url: string;
  scope: string;
  display: string;
  theme_color: string;
  background_color: string;
  icons: ManifestIcon[];
}

const manifest = JSON.parse(
  readFileSync("public/manifest.webmanifest", "utf8"),
) as Manifest;
const html = readFileSync("index.html", "utf8");
const sw = readFileSync("public/sw.js", "utf8");

describe("web app manifest", () => {
  it("has the install-critical fields", () => {
    expect(manifest.name.length).toBeGreaterThan(0);
    expect(manifest.short_name).toBe("remember");
    expect(manifest.start_url).toBe("/");
    expect(manifest.scope).toBe("/");
    expect(manifest.display).toBe("standalone");
    expect(manifest.theme_color).toBe("#F5ECDD");
    expect(manifest.background_color).toBe("#F5ECDD");
  });

  it("declares standard + maskable icons; SVG icons exist in the repo", () => {
    const pngSizes = manifest.icons
      .filter((i) => i.type === "image/png")
      .map((i) => i.sizes);
    expect(pngSizes).toContain("192x192");
    expect(pngSizes).toContain("512x512");
    expect(
      manifest.icons.some(
        (i) => i.purpose === "maskable" && i.sizes === "512x512",
      ),
    ).toBe(true);
    for (const icon of manifest.icons.filter(
      (i) => i.type === "image/svg+xml",
    )) {
      expect(existsSync(`public${icon.src}`), icon.src).toBe(true);
    }
  });

  it("is linked from the HTML entry with iOS/Android install metadata", () => {
    expect(html).toContain('rel="manifest"');
    expect(html).toContain("apple-touch-icon");
    expect(html).toContain('name="apple-mobile-web-app-capable"');
    expect(html).toContain('name="mobile-web-app-capable"');
    expect(html).toContain('name="theme-color"');
    expect(html).toContain("viewport-fit=cover");
  });
});

describe("service worker strategy", () => {
  it("uses versioned cache names and deletes obsolete caches on activate", () => {
    expect(sw).toContain("SW_VERSION");
    expect(sw).toContain("remember-shell-");
    expect(sw).toContain("remember-runtime-");
    expect(sw).toContain('addEventListener("activate"');
    expect(sw).toContain("caches.delete");
    expect(sw).toContain("skipWaiting");
    expect(sw).toContain("clients.claim");
  });

  it("uses network-first navigation with the cached shell as fallback", () => {
    expect(sw).toContain('request.mode === "navigate"');
    expect(sw).toContain('caches.match("/")');
  });

  it("limits cache-first behavior to fingerprinted build assets", () => {
    expect(sw).toContain('const CACHE_FIRST_PREFIXES = ["/assets/"]');
    expect(sw).toContain("matchesPrefix(url, CACHE_FIRST_PREFIXES)");
  });

  it("refreshes word data online and uses cached data only as an offline fallback", () => {
    expect(sw).toContain('"/levels/"');
    expect(sw).toContain('"/masks/"');
    expect(sw).toContain('"/glyphs/"');
    expect(sw).toContain('"/audio/"');
    expect(sw).toContain("matchesPrefix(url, OFFLINE_DATA_PREFIXES)");
    expect(sw).toContain(".catch((error) =>");
  });

  it("does not cache arbitrary same-origin requests or touch localStorage", () => {
    expect(sw).not.toContain("localStorage");
    expect(sw).toContain("if (matchesPrefix(url, CACHE_FIRST_PREFIXES))");
    expect(sw).toContain("if (matchesPrefix(url, OFFLINE_DATA_PREFIXES))");
  });

  it("is registered from the app only in production builds", () => {
    const main = readFileSync("src/app/main.ts", "utf8");
    expect(main).toContain("import.meta.env.PROD");
    expect(main).toContain('register("/sw.js")');
  });
});
