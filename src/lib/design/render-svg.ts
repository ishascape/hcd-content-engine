import type { DesignDoc, Fill, ImageLayer, Layer, ShapeLayer, TextLayer } from "../types";
import { snapWeight, type TextMeasurer } from "./fonts";
import { fitText } from "./text";

export interface RenderOptions {
  measurer: TextMeasurer;
  /** Returns an href (URL or data URI) for an asset id. */
  resolveImage: (assetId: string) => string | null;
  /** Adds data attributes used by the editor for hit-testing. */
  interactive?: boolean;
  selectedId?: string | null;
}

export function esc(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function n(v: number) {
  return Math.round(v * 100) / 100;
}

function fillDef(id: string, fill: Fill, layer: Layer): string {
  if (fill.type === "solid") return "";
  const stops = (fill.stops ?? [])
    .map((s) => `<stop offset="${s.offset}" stop-color="${esc(s.color)}" stop-opacity="${s.opacity ?? 1}"/>`)
    .join("");
  if (fill.type === "radial") {
    return `<radialGradient id="${id}" cx="50%" cy="50%" r="50%">${stops}</radialGradient>`;
  }
  const a = ((fill.angle ?? 90) * Math.PI) / 180;
  const x1 = 0.5 - Math.cos(a) / 2;
  const y1 = 0.5 - Math.sin(a) / 2;
  const x2 = 0.5 + Math.cos(a) / 2;
  const y2 = 0.5 + Math.sin(a) / 2;
  void layer;
  return `<linearGradient id="${id}" x1="${n(x1)}" y1="${n(y1)}" x2="${n(x2)}" y2="${n(y2)}">${stops}</linearGradient>`;
}

function fillRef(id: string, fill: Fill | null): string {
  if (!fill) return "none";
  if (fill.type === "solid") return esc(fill.color ?? "#000");
  return `url(#${id})`;
}

function commonAttrs(layer: Layer, opts: RenderOptions) {
  const parts: string[] = [];
  if (layer.opacity !== undefined && layer.opacity !== 1) parts.push(`opacity="${layer.opacity}"`);
  if (layer.rotation) {
    const cx = layer.x + layer.width / 2;
    const cy = layer.y + layer.height / 2;
    parts.push(`transform="rotate(${n(layer.rotation)} ${n(cx)} ${n(cy)})"`);
  }
  if (opts.interactive) parts.push(`data-layer-id="${esc(layer.id)}"`);
  return parts.join(" ");
}

function renderShape(layer: ShapeLayer, defs: string[], opts: RenderOptions): string {
  const gid = `g_${layer.id}`;
  if (layer.fill && layer.fill.type !== "solid") defs.push(fillDef(gid, layer.fill, layer));
  const fill = fillRef(gid, layer.fill);
  const stroke = layer.stroke ? `stroke="${esc(layer.stroke.color)}" stroke-width="${layer.stroke.width}"` : "";
  const attrs = commonAttrs(layer, opts);
  switch (layer.shape) {
    case "ellipse":
      return `<ellipse cx="${n(layer.x + layer.width / 2)}" cy="${n(layer.y + layer.height / 2)}" rx="${n(layer.width / 2)}" ry="${n(layer.height / 2)}" fill="${fill}" ${stroke} ${attrs}/>`;
    case "line":
      return `<line x1="${n(layer.x)}" y1="${n(layer.y)}" x2="${n(layer.x + layer.width)}" y2="${n(layer.y + layer.height)}" stroke="${esc(layer.stroke?.color ?? "#000")}" stroke-width="${layer.stroke?.width ?? 1}" ${attrs}/>`;
    case "path":
      // Path coordinates are in a 0..100 box, scaled to the layer.
      return `<g ${attrs}><path d="${esc(layer.path ?? "")}" transform="translate(${n(layer.x)} ${n(layer.y)}) scale(${n(layer.width / 100)} ${n(layer.height / 100)})" fill="${fill}" ${stroke}/></g>`;
    default:
      return `<rect x="${n(layer.x)}" y="${n(layer.y)}" width="${n(layer.width)}" height="${n(layer.height)}" rx="${n(layer.radius ?? 0)}" fill="${fill}" ${stroke} ${attrs}/>`;
  }
}

function renderImage(layer: ImageLayer, defs: string[], opts: RenderOptions): string {
  const href = opts.resolveImage(layer.assetId);
  const attrs = commonAttrs(layer, opts);
  if (!href) {
    return `<rect x="${n(layer.x)}" y="${n(layer.y)}" width="${n(layer.width)}" height="${n(layer.height)}" fill="#e5e7eb" ${attrs}/>`;
  }
  let filter = "";
  if (layer.shadow) {
    const fid = `s_${layer.id}`;
    defs.push(
      `<filter id="${fid}" x="-30%" y="-30%" width="160%" height="170%"><feDropShadow dx="0" dy="${n(layer.shadow.dy)}" stdDeviation="${n(layer.shadow.blur)}" flood-color="#0b1320" flood-opacity="${layer.shadow.opacity}"/></filter>`,
    );
    filter = `filter="url(#${fid})"`;
  }
  const par = layer.fit === "cover" ? "xMidYMid slice" : "xMidYMid meet";
  let clip = "";
  if (layer.fit === "cover") {
    const cid = `c_${layer.id}`;
    defs.push(`<clipPath id="${cid}"><rect x="${n(layer.x)}" y="${n(layer.y)}" width="${n(layer.width)}" height="${n(layer.height)}"/></clipPath>`);
    clip = `clip-path="url(#${cid})"`;
  }
  return `<g ${attrs} ${clip}><image href="${esc(href)}" x="${n(layer.x)}" y="${n(layer.y)}" width="${n(layer.width)}" height="${n(layer.height)}" preserveAspectRatio="${par}" ${filter}/></g>`;
}

export function renderText(layer: TextLayer, opts: RenderOptions): string {
  const m = opts.measurer;
  const fit = fitText(m, layer);
  const weight = snapWeight(layer.fontFamily, layer.fontWeight);
  const bg = layer.background;
  const padX = bg?.paddingX ?? 0;
  const padY = bg?.paddingY ?? 0;
  const innerW = layer.width - padX * 2;
  const innerH = layer.height - padY * 2;
  const va = layer.verticalAlign ?? "top";
  let top = layer.y + padY;
  if (va === "middle") top = layer.y + padY + (innerH - fit.blockHeight) / 2;
  if (va === "bottom") top = layer.y + padY + innerH - fit.blockHeight;
  const ascent = m.ascent(layer.fontFamily, weight) * fit.fontSize;
  // Visually centre cap-height inside the line box.
  const firstBaseline = top + Math.min(ascent, fit.fontSize * 0.86);

  let anchor = "start";
  let tx = layer.x + padX;
  if (layer.align === "center") {
    anchor = "middle";
    tx = layer.x + layer.width / 2;
  } else if (layer.align === "right") {
    anchor = "end";
    tx = layer.x + layer.width - padX;
  }

  let bgRect = "";
  if (bg) {
    // Pill hugs the text rather than the full layer box.
    const w = Math.min(layer.width, fit.widest + padX * 2);
    const h = fit.blockHeight + padY * 2;
    let bx = layer.x;
    if (layer.align === "center") bx = layer.x + (layer.width - w) / 2;
    if (layer.align === "right") bx = layer.x + layer.width - w;
    const by = top - padY;
    bgRect = `<rect x="${n(bx)}" y="${n(by)}" width="${n(w)}" height="${n(h)}" rx="${n(Math.min(bg.radius, h / 2))}" fill="${esc(bg.color)}"/>`;
  }
  void innerW;

  const tspans = fit.lines
    .map((line, i) => `<tspan x="${n(tx)}" y="${n(firstBaseline + i * fit.lineHeightPx)}">${esc(line)}</tspan>`)
    .join("");
  const ls = layer.letterSpacing ? `letter-spacing="${layer.letterSpacing}"` : "";
  return `<g ${commonAttrs(layer, opts)}>${bgRect}<text font-family="${esc(layer.fontFamily)}" font-weight="${weight}" font-size="${n(fit.fontSize)}" fill="${esc(layer.color)}" text-anchor="${anchor}" ${ls}>${tspans}</text></g>`;
}

export function renderSvg(doc: DesignDoc, opts: RenderOptions): string {
  const defs: string[] = [];
  const body: string[] = [];
  for (const layer of doc.layers) {
    if (layer.hidden) continue;
    if (layer.type === "shape") body.push(renderShape(layer, defs, opts));
    else if (layer.type === "image") body.push(renderImage(layer, defs, opts));
    else body.push(renderText(layer, opts));
  }
  if (opts.interactive && opts.selectedId) {
    const sel = doc.layers.find((l) => l.id === opts.selectedId);
    if (sel) {
      body.push(
        `<rect x="${n(sel.x)}" y="${n(sel.y)}" width="${n(sel.width)}" height="${n(sel.height)}" fill="none" stroke="#2563eb" stroke-width="${Math.max(2, doc.width / 400)}" stroke-dasharray="8 6" pointer-events="none"/>`,
      );
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${doc.width}" height="${doc.height}" viewBox="0 0 ${doc.width} ${doc.height}"><defs>${defs.join("")}</defs>${body.join("")}</svg>`;
}
