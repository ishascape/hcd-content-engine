import { Resvg } from "@resvg/resvg-js";
import { fontFilePaths } from "../design/fonts-server";
import { esc } from "../design/render-svg";
import { mix } from "../design/color";

/**
 * Draws a clearly labelled placeholder packshot (transparent PNG) so the
 * design engine can be demonstrated before real photography is uploaded.
 * Every placeholder carries a visible "PLACEHOLDER IMAGE" label.
 */
export function placeholderPackshot(opts: { title: string; brandWordmark: string; category: string; primary: string; accent: string; onWhite?: boolean }): Buffer {
  const W = 900;
  const H = 900;
  const { primary, accent } = opts;
  const side = mix(primary, "#000000", 0.35);
  const top = mix(primary, "#FFFFFF", 0.25);
  const words = opts.title.replace(opts.brandWordmark, "").split(/\s+[–—-]\s+/)[0].replace(/\s*\([^)]*\)/g, "").trim().split(/\s+/);
  const lines: string[] = [];
  let line = "";
  for (const w of words) {
    if ((line + " " + w).trim().length > 16) {
      lines.push(line.trim());
      line = w;
    } else line = `${line} ${w}`;
  }
  if (line.trim()) lines.push(line.trim());
  const titleSpans = lines
    .slice(0, 3)
    .map((l, i) => `<tspan x="170" y="${440 + i * 52}">${esc(l)}</tspan>`)
    .join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  ${opts.onWhite ? `<rect width="${W}" height="${H}" fill="#FFFFFF"/>` : ""}
  <ellipse cx="450" cy="800" rx="330" ry="36" fill="#000" opacity="0.10"/>
  <polygon points="140,250 640,250 760,170 260,170" fill="${top}"/>
  <polygon points="640,250 760,170 760,700 640,790" fill="${side}"/>
  <rect x="140" y="250" width="500" height="540" fill="${primary}"/>
  <rect x="140" y="640" width="500" height="150" fill="${mix(primary, "#000000", 0.15)}"/>
  <ellipse cx="450" cy="210" rx="120" ry="20" fill="${mix(side, "#000000", 0.3)}"/>
  <rect x="140" y="250" width="16" height="540" fill="${accent}"/>
  <text x="170" y="330" font-family="Plus Jakarta Sans" font-weight="800" font-size="54" fill="#FFFFFF">${esc(opts.brandWordmark)}</text>
  <rect x="170" y="355" width="80" height="6" fill="${accent}"/>
  <text font-family="Inter" font-weight="600" font-size="40" fill="#FFFFFF">${titleSpans}</text>
  <text x="170" y="700" font-family="Inter" font-weight="500" font-size="24" fill="#FFFFFF" opacity="0.85">${esc(opts.category.toUpperCase())}</text>
  <rect x="170" y="726" width="300" height="40" rx="6" fill="#FFFFFF" opacity="0.92"/>
  <text x="186" y="754" font-family="Inter" font-weight="600" font-size="20" fill="#B42318">PLACEHOLDER IMAGE</text>
</svg>`;
  const resvg = new Resvg(svg, { font: { fontFiles: fontFilePaths(), loadSystemFonts: false, defaultFontFamily: "Inter" } });
  return Buffer.from(resvg.render().asPng());
}
