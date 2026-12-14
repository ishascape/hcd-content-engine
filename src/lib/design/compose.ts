import type {
  BrandIdentity,
  CreativeStyle,
  DesignDoc,
  FormatKey,
  ImageLayer,
  Layer,
  LayoutKey,
  ShapeLayer,
  TextLayer,
} from "../types";
import { bestText, isDark, mix } from "./color";
import { FORMATS } from "./presets";

/**
 * Programmatic composition engine.
 *
 * Every layout is defined in proportional terms and recomputed for each
 * aspect ratio (portrait, square, story, landscape), so a Facebook landscape
 * graphic is re-laid-out rather than cropped or stretched. Product photos are
 * placed with `preserveAspect` and `fit: contain`: they are never distorted.
 */

export interface ComposeProduct {
  id: string;
  name: string;
  assetId: string | null;
  /** width / height of the cut-out image. */
  aspect: number;
}

export interface ComposeCopy {
  eyebrow?: string;
  headline: string;
  subhead?: string;
  bullets?: string[];
  cta: string;
  badge?: string;
  columns?: { title: string; points: string[] }[];
}

export interface ComposeInput {
  format: FormatKey;
  style: CreativeStyle;
  layout: LayoutKey;
  brand: BrandIdentity;
  parentName: string;
  seed: number;
  products: ComposeProduct[];
  copy: ComposeCopy;
  contact: { website: string; phone: string; email: string };
  backgroundAssetId?: string | null;
  logoAssetId?: string | null;
  logoAspect?: number;
  slideIndex?: number;
  slideCount?: number;
  productScale?: number;
  textDensity?: "normal" | "reduced";
}

// ------------------------------------------------------------------ helpers

export function rng(seed: number) {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

type Orientation = "landscape" | "square" | "portrait" | "story";

function orientationOf(w: number, h: number): Orientation {
  const a = w / h;
  if (a > 1.25) return "landscape";
  if (a >= 0.95) return "square";
  if (a >= 0.7) return "portrait";
  return "story";
}

export interface StylePalette {
  bg: string;
  bgAlt: string;
  panel: string;
  panelSoft: string;
  ink: string;
  muted: string;
  accent: string;
  ctaBg: string;
  ctaInk: string;
  onPanel: string;
  dark: boolean;
}

export function stylePalette(brand: BrandIdentity, style: CreativeStyle): StylePalette {
  const c = brand.colors;
  const white = "#FFFFFF";
  const base = (bg: string, bgAlt: string, panel: string, accent: string): StylePalette => {
    const dark = isDark(bg);
    const ink = dark ? white : c.ink;
    return {
      bg,
      bgAlt,
      panel,
      panelSoft: mix(panel, bg, 0.82),
      ink,
      muted: dark ? mix(white, bg, 0.1) : mix(c.ink, bg, 0.3),
      accent,
      ctaBg: accent,
      ctaInk: bestText(accent, [white, c.ink]),
      onPanel: bestText(panel, [white, c.ink]),
      dark,
    };
  };
  switch (style) {
    case "minimal_premium":
      return base(c.paper, mix(c.paper, white, 0.6), mix(c.primary, c.paper, 0.86), c.primary);
    case "clinical":
      return base(white, mix(c.primary, white, 0.93), mix(c.primary, white, 0.88), c.primary);
    case "industrial":
      return base(mix(c.ink, "#000000", 0.25), mix(c.ink, "#000000", 0.05), mix(c.ink, white, 0.1), c.accent);
    case "editorial":
      return base(c.paper, c.paper, c.secondary, c.primary);
    case "educational":
      return base(mix(c.secondary, white, 0.92), white, mix(c.secondary, white, 0.75), c.primary);
    case "lifestyle":
      return base(mix(c.accent, c.paper, 0.85), mix(c.secondary, c.paper, 0.85), mix(c.secondary, c.paper, 0.6), c.primary);
    case "promotional":
      return base(c.primary, mix(c.primary, white, 0.15), mix(c.primary, "#000000", 0.25), c.accent);
    case "comparison":
      return base(white, mix(c.primary, white, 0.95), mix(c.primary, white, 0.9), c.primary);
  }
}

let uid = 0;
function lid(prefix: string) {
  uid += 1;
  return `${prefix}_${uid.toString(36)}`;
}

function rect(name: string, x: number, y: number, w: number, h: number, color: string, extra: Partial<ShapeLayer> = {}): ShapeLayer {
  return { id: lid("shape"), type: "shape", name, shape: "rect", x, y, width: w, height: h, fill: { type: "solid", color }, role: "decor", ...extra };
}

function ellipse(name: string, x: number, y: number, w: number, h: number, color: string, extra: Partial<ShapeLayer> = {}): ShapeLayer {
  return { id: lid("shape"), type: "shape", name, shape: "ellipse", x, y, width: w, height: h, fill: { type: "solid", color }, role: "decor", ...extra };
}

function text(name: string, role: TextLayer["role"], props: Omit<TextLayer, "id" | "type" | "name" | "role">): TextLayer {
  return { id: lid("text"), type: "text", name, role, ...props };
}

/** Fit an image with a known aspect inside a box, anchored to the box's bottom centre. */
function fitBox(aspect: number, x: number, y: number, w: number, h: number, anchor: "center" | "bottom" = "center") {
  const a = aspect > 0 ? aspect : 1;
  let fw = w;
  let fh = w / a;
  if (fh > h) {
    fh = h;
    fw = h * a;
  }
  const fx = x + (w - fw) / 2;
  const fy = anchor === "bottom" ? y + h - fh : y + (h - fh) / 2;
  return { x: fx, y: fy, w: fw, h: fh };
}

interface Ctx {
  /** Top/bottom safe zones (Instagram Stories UI covers 250px top and 340px bottom). */
  top: number;
  bottom: number;
  W: number;
  H: number;
  B: number;
  m: number;
  o: Orientation;
  pal: StylePalette;
  r: () => number;
  input: ComposeInput;
  display: TextLayer["fontFamily"];
  body: TextLayer["fontFamily"];
  reduced: boolean;
}

function productLayer(ctx: Ctx, p: ComposeProduct | undefined, box: { x: number; y: number; w: number; h: number }, anchor: "center" | "bottom" = "center"): Layer[] {
  const scale = Math.max(0.5, Math.min(1.6, ctx.input.productScale ?? 1));
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  const sw = box.w * scale;
  const sh = box.h * scale;
  const scaled = { x: cx - sw / 2, y: anchor === "bottom" ? box.y + box.h - sh : cy - sh / 2, w: sw, h: sh };
  if (!p || !p.assetId) {
    const ph = rect("Product photo needed", scaled.x, scaled.y, scaled.w, scaled.h, mix(ctx.pal.bg, ctx.pal.ink, 0.08), { radius: ctx.B * 0.02, role: "product" });
    const label = text("Missing photo label", "label", {
      x: scaled.x,
      y: scaled.y + scaled.h / 2 - ctx.B * 0.03,
      width: scaled.w,
      height: ctx.B * 0.06,
      text: p ? `Add a photo of ${p.name}` : "Add a product photo",
      fontFamily: ctx.body,
      fontWeight: 500,
      fontSize: ctx.B * 0.026,
      lineHeight: 1.2,
      color: ctx.pal.muted,
      align: "center",
      maxLines: 2,
    });
    return [ph, label];
  }
  const f = fitBox(p.aspect, scaled.x, scaled.y, scaled.w, scaled.h, anchor);
  const img: ImageLayer = {
    id: lid("img"),
    type: "image",
    name: p.name,
    role: "product",
    assetId: p.assetId,
    x: f.x,
    y: f.y,
    width: f.w,
    height: f.h,
    fit: "contain",
    preserveAspect: true,
    shadow: { blur: ctx.B * 0.022, dy: ctx.B * 0.018, opacity: ctx.pal.dark ? 0.45 : 0.18 },
  };
  return [img];
}

function header(ctx: Ctx, color: string, align: "left" | "center" = "left"): { layers: Layer[]; bottom: number } {
  const { W, B, m, input } = ctx;
  const h = B * 0.05;
  const layers: Layer[] = [];
  if (input.logoAssetId) {
    const a = input.logoAspect ?? 3;
    const lw = Math.min(W * 0.32, h * a);
    layers.push({
      id: lid("img"),
      type: "image",
      name: "Logo",
      role: "logo",
      assetId: input.logoAssetId,
      x: align === "center" ? (W - lw) / 2 : m,
      y: ctx.top,
      width: lw,
      height: h,
      fit: "contain",
      preserveAspect: true,
      shadow: null,
    });
  } else {
    layers.push(
      text("Wordmark", "logo", {
        x: m,
        y: ctx.top,
        width: align === "center" ? W - 2 * m : W * 0.5,
        height: h,
        text: input.brand.wordmark,
        fontFamily: "Plus Jakarta Sans",
        fontWeight: 800,
        fontSize: B * 0.04,
        lineHeight: 1,
        letterSpacing: -0.5,
        color,
        align,
        verticalAlign: "middle",
        maxLines: 1,
      }),
    );
  }
  if (input.brand.key !== "parent" && align === "left") {
    layers.push(
      text("Parent company", "label", {
        x: W * 0.5,
        y: ctx.top,
        width: W * 0.5 - m,
        height: h,
        text: `by ${input.parentName}`,
        fontFamily: ctx.body,
        fontWeight: 500,
        fontSize: B * 0.022,
        lineHeight: 1,
        // Same colour as the wordmark: the label can sit over a tinted photo panel.
        color,
        align: "right",
        verticalAlign: "middle",
        maxLines: 1,
      }),
    );
  }
  return { layers, bottom: ctx.top + h };
}

function footer(ctx: Ctx, color: string, align: "left" | "center" = "left"): { layers: Layer[]; top: number } {
  const { W, H, B, m, input } = ctx;
  const size = B * 0.024;
  const h = size * 1.4;
  const top = H - ctx.bottom - h;
  const parts = [input.contact.website, input.contact.phone];
  if (ctx.o === "story" || ctx.o === "portrait") parts.push(input.contact.email);
  return {
    top,
    layers: [
      text("Contact details", "contact", {
        x: m,
        y: top,
        width: W - 2 * m,
        height: h,
        text: parts.join("   ·   "),
        fontFamily: ctx.body,
        fontWeight: 500,
        fontSize: size,
        minFontSize: size * 0.7,
        lineHeight: 1.2,
        color,
        align,
        verticalAlign: "middle",
        maxLines: 1,
      }),
    ],
  };
}

function cta(ctx: Ctx, x: number, y: number, w: number, align: "left" | "center" | "right", bg = ctx.pal.ctaBg, ink = ctx.pal.ctaInk): TextLayer {
  const size = ctx.B * 0.03;
  const padY = size * 0.6;
  return text("Call to action", "cta", {
    x,
    y,
    width: w,
    height: size + padY * 2,
    text: ctx.input.copy.cta,
    fontFamily: "Plus Jakarta Sans",
    fontWeight: 600,
    fontSize: size,
    minFontSize: size * 0.75,
    lineHeight: 1,
    color: ink,
    align,
    maxLines: 1,
    background: { color: bg, radius: 999, paddingX: size * 1.1, paddingY: padY },
  });
}

function ctaHeight(ctx: Ctx) {
  const size = ctx.B * 0.03;
  return size + size * 1.2;
}

function eyebrow(ctx: Ctx, x: number, y: number, w: number, align: "left" | "center", color: string): TextLayer | null {
  if (!ctx.input.copy.eyebrow) return null;
  return text("Eyebrow", "label", {
    x,
    y,
    width: w,
    height: ctx.B * 0.035,
    text: ctx.input.copy.eyebrow,
    fontFamily: ctx.body,
    fontWeight: 600,
    fontSize: ctx.B * 0.024,
    lineHeight: 1.1,
    letterSpacing: ctx.B * 0.003,
    uppercase: true,
    color,
    align,
    maxLines: 1,
  });
}

function headline(ctx: Ctx, x: number, y: number, w: number, h: number, align: "left" | "center", color: string, scale = 1): TextLayer {
  const serif = ctx.display === "Instrument Serif";
  const size = ctx.B * (ctx.o === "landscape" ? 0.105 : 0.088) * scale;
  return text("Headline", "headline", {
    x,
    y,
    width: w,
    height: h,
    text: ctx.input.copy.headline,
    fontFamily: ctx.display,
    fontWeight: serif ? 400 : 800,
    fontSize: serif ? size * 1.18 : size,
    minFontSize: size * 0.5,
    lineHeight: serif ? 0.98 : 1.02,
    letterSpacing: serif ? -1 : -1.5,
    color,
    align,
    maxLines: 4,
  });
}

function subhead(ctx: Ctx, x: number, y: number, w: number, h: number, align: "left" | "center", color: string): TextLayer | null {
  if (!ctx.input.copy.subhead || ctx.reduced) return null;
  const size = ctx.B * 0.03;
  return text("Supporting text", "subhead", {
    x,
    y,
    width: w,
    height: h,
    text: ctx.input.copy.subhead,
    fontFamily: ctx.body,
    fontWeight: 400,
    fontSize: size,
    minFontSize: size * 0.75,
    lineHeight: 1.35,
    color,
    align,
    maxLines: 3,
  });
}

function bulletList(ctx: Ctx, x: number, y: number, w: number, h: number, color: string, items: string[]): Layer[] {
  const list = (ctx.reduced ? items.slice(0, 2) : items).slice(0, 4);
  if (list.length === 0) return [];
  const rowH = h / list.length;
  const size = Math.min(ctx.B * 0.03, rowH * 0.32);
  const dot = size * 1.25;
  const out: Layer[] = [];
  list.forEach((item, i) => {
    const ry = y + i * rowH;
    out.push(ellipse(`Bullet ${i + 1} marker`, x, ry + (size * 1.3 - dot) / 2 + size * 0.1, dot, dot, ctx.pal.accent));
    out.push({
      id: lid("shape"),
      type: "shape",
      name: `Bullet ${i + 1} tick`,
      shape: "path",
      role: "decor",
      x: x + dot * 0.27,
      y: ry + (size * 1.3 - dot) / 2 + size * 0.1 + dot * 0.3,
      width: dot * 0.46,
      height: dot * 0.38,
      fill: null,
      path: "M5 50 L38 85 L95 10",
      stroke: { color: bestText(ctx.pal.accent, ["#FFFFFF", ctx.input.brand.colors.ink]), width: 16 },
    });
    out.push(
      text(`Bullet ${i + 1}`, "bullet", {
        x: x + dot * 1.6,
        y: ry,
        width: w - dot * 1.6,
        height: rowH * 0.92,
        text: item,
        fontFamily: ctx.body,
        fontWeight: 500,
        fontSize: size,
        minFontSize: size * 0.72,
        lineHeight: 1.3,
        color,
        align: "left",
        maxLines: 2,
      }),
    );
  });
  return out;
}

// ------------------------------------------------------------------ backgrounds

function backgroundLayers(ctx: Ctx): Layer[] {
  const { W, H, pal, input, B } = ctx;
  const layers: Layer[] = [];
  const base = rect("Background", 0, 0, W, H, pal.bg, { role: "background", locked: false });
  layers.push(base);

  if (input.backgroundAssetId) {
    layers.push({
      id: lid("img"),
      type: "image",
      name: "Generated background",
      role: "background",
      assetId: input.backgroundAssetId,
      x: 0,
      y: 0,
      width: W,
      height: H,
      fit: "cover",
      preserveAspect: true,
      shadow: null,
    });
    // Scrim keeps text readable over imagery.
    layers.push({
      ...rect("Legibility scrim", 0, 0, W, H, pal.bg, { role: "background" }),
      fill: {
        type: "linear",
        angle: 90,
        stops: [
          { offset: 0, color: pal.bg, opacity: 0.92 },
          { offset: 0.45, color: pal.bg, opacity: 0.55 },
          { offset: 1, color: pal.bg, opacity: 0.15 },
        ],
      },
    });
    return layers;
  }

  switch (input.style) {
    case "minimal_premium":
      layers.push({
        ...ellipse("Soft glow", W * 0.15, H * 0.2, W * 0.9, W * 0.9, pal.bgAlt),
        fill: { type: "radial", stops: [{ offset: 0, color: "#FFFFFF", opacity: 0.85 }, { offset: 1, color: "#FFFFFF", opacity: 0 }] },
      });
      break;
    case "clinical": {
      base.fill = { type: "linear", angle: 90, stops: [{ offset: 0, color: "#FFFFFF" }, { offset: 1, color: pal.bgAlt }] };
      const grid = Array.from({ length: 9 }, (_, i) => `M0 ${(i + 1) * 10} H100 M${(i + 1) * 10} 0 V100`).join(" ");
      layers.push({
        id: lid("shape"),
        type: "shape",
        name: "Grid texture",
        shape: "path",
        role: "decor",
        x: 0,
        y: 0,
        width: W,
        height: H,
        fill: null,
        path: grid,
        stroke: { color: input.brand.colors.primary, width: 0.06 },
        opacity: 0.18,
      });
      break;
    }
    case "industrial": {
      const stripes = Array.from({ length: 14 }, (_, i) => `M${i * 16 - 60} 100 L${i * 16} 0 L${i * 16 + 6} 0 L${i * 16 - 54} 100 Z`).join(" ");
      layers.push({
        id: lid("shape"),
        type: "shape",
        name: "Diagonal texture",
        shape: "path",
        role: "decor",
        x: 0,
        y: 0,
        width: W,
        height: H,
        fill: { type: "solid", color: pal.accent },
        path: stripes,
        opacity: 0.05,
      });
      layers.push(rect("Accent rule", 0, H - B * 0.012, W, B * 0.012, pal.accent));
      break;
    }
    case "lifestyle":
      base.fill = { type: "linear", angle: 60, stops: [{ offset: 0, color: pal.bg }, { offset: 1, color: pal.bgAlt }] };
      layers.push(ellipse("Warm shape", W * 0.55, -H * 0.1, W * 0.7, W * 0.7, pal.panel, { opacity: 0.35 }));
      layers.push(ellipse("Cool shape", -W * 0.2, H * 0.65, W * 0.6, W * 0.6, mix(input.brand.colors.secondary, "#FFFFFF", 0.6), { opacity: 0.35 }));
      break;
    case "promotional":
      layers.push({
        ...ellipse("Light bloom", W * 0.1, H * 0.15, W * 1.0, W * 1.0, pal.bgAlt),
        fill: { type: "radial", stops: [{ offset: 0, color: "#FFFFFF", opacity: 0.16 }, { offset: 1, color: "#FFFFFF", opacity: 0 }] },
      });
      break;
    default:
      break;
  }
  return layers;
}

// ------------------------------------------------------------------ layouts

function heroSplit(ctx: Ctx): Layer[] {
  const { W, H, B, m, o, pal, r, input } = ctx;
  const out: Layer[] = [];
  const hd = header(ctx, pal.ink);
  if (o === "landscape" || o === "square") {
    const mirror = r() > 0.6;
    const panelX = mirror ? 0 : W * 0.56;
    out.push(rect("Product panel", panelX, 0, W * 0.44, H, pal.panelSoft, { radius: 0 }));
    const colX = mirror ? W * 0.5 : m;
    const colW = W * 0.46 - m * 0.5;
    out.push(...hd.layers.map((l) => (mirror && l.role === "logo" ? { ...l, x: colX } : l)).filter((l) => !(mirror && l.name === "Parent company")));
    let y = hd.bottom + B * 0.06;
    const eb = eyebrow(ctx, colX, y, colW, "left", pal.accent);
    if (eb) {
      out.push(eb);
      y += B * 0.05;
    }
    const hh = H * (o === "square" ? 0.3 : 0.34);
    out.push(headline(ctx, colX, y, colW, hh, "left", pal.ink, o === "square" ? 0.9 : 1));
    y += hh + B * 0.02;
    const sh = subhead(ctx, colX, y, colW, H * 0.16, "left", pal.muted);
    if (sh) out.push(sh);
    const ft = footer(ctx, pal.muted);
    out.push({ ...cta(ctx, colX, ft.top - ctaHeight(ctx) - B * 0.04, colW, "left") });
    out.push(...ft.layers.map((l) => ({ ...l, x: colX, width: colW, text: (l as TextLayer).text })));
    const box = { x: (mirror ? 0 : W * 0.53) + m * 0.5, y: m * 1.3, w: W * 0.47 - m * 1.1, h: H - 2.6 * m };
    out.push(...productLayer(ctx, input.products[0], box));
    return out;
  }

  out.push(...hd.layers);
  let y = hd.bottom + B * (o === "story" ? 0.05 : 0.055);
  const eb = eyebrow(ctx, m, y, W - 2 * m, "left", pal.accent);
  if (eb) {
    out.push(eb);
    y += B * 0.05;
  }
  const headH = H * (o === "story" ? 0.17 : 0.2);
  out.push(headline(ctx, m, y, W * 0.86, headH, "left", pal.ink));
  y += headH + B * 0.02;
  const sh = subhead(ctx, m, y, W * 0.78, B * 0.1, "left", pal.muted);
  if (sh) {
    out.push(sh);
    y += B * 0.11;
  }
  const ft = footer(ctx, pal.muted);
  const ctaY = ft.top - ctaHeight(ctx) - B * 0.035;
  const prodTop = y + B * 0.02;
  const prodBottom = ctaY - B * 0.03;
  const variant = Math.floor(r() * 3);
  if (variant === 0) {
    const d = Math.min(W * 0.86, (prodBottom - prodTop) * 1.05);
    out.push(ellipse("Spotlight circle", W - m - d * 0.92, prodTop + (prodBottom - prodTop - d) / 2, d, d, pal.panelSoft));
  } else if (variant === 1) {
    out.push(rect("Base panel", m, prodTop + (prodBottom - prodTop) * 0.35, W - 2 * m, (prodBottom - prodTop) * 0.65 + B * 0.02, pal.panelSoft, { radius: B * 0.03 }));
  } else {
    const aw = W * 0.62;
    out.push({
      id: lid("shape"),
      type: "shape",
      name: "Arch",
      shape: "path",
      role: "decor",
      x: W - m - aw,
      y: prodTop,
      width: aw,
      height: prodBottom - prodTop,
      fill: { type: "solid", color: pal.panelSoft },
      path: "M0 100 L0 50 A50 50 0 0 1 100 50 L100 100 Z",
    });
  }
  const box = { x: W * 0.16, y: prodTop, w: W * 0.84 - m, h: prodBottom - prodTop };
  out.push(...productLayer(ctx, input.products[0], box, "bottom"));
  out.push(cta(ctx, m, ctaY, W * 0.6, "left"));
  out.push(...ft.layers);
  return out;
}

function centeredStage(ctx: Ctx): Layer[] {
  const { W, H, B, m, o, pal, input } = ctx;
  const out: Layer[] = [];
  if (o === "landscape") return heroSplit(ctx);
  const hd = header(ctx, pal.ink, "center");
  out.push(...hd.layers);
  let y = hd.bottom + B * 0.05;
  const eb = eyebrow(ctx, m, y, W - 2 * m, "center", pal.accent);
  if (eb) {
    out.push(eb);
    y += B * 0.05;
  }
  const headH = H * (o === "story" ? 0.15 : 0.17);
  out.push(headline(ctx, m * 1.5, y, W - 3 * m, headH, "center", pal.ink, 0.92));
  y += headH + B * 0.02;
  const ft = footer(ctx, pal.muted, "center");
  const ctaY = ft.top - ctaHeight(ctx) - B * 0.04;
  const shH = ctx.reduced || !input.copy.subhead ? 0 : B * 0.08;
  const stageTop = y;
  const stageBottom = ctaY - shH - B * 0.03;
  const d = Math.min(W - 2 * m, (stageBottom - stageTop) * 0.98);
  out.push(ellipse("Stage circle", (W - d) / 2, stageTop + (stageBottom - stageTop - d) / 2, d, d, pal.panelSoft));
  out.push(ellipse("Floor shadow", W * 0.3, stageBottom - B * 0.035, W * 0.4, B * 0.04, "#0B1320", { opacity: pal.dark ? 0.35 : 0.08 }));
  const box = { x: (W - d * 0.78) / 2, y: stageTop + (stageBottom - stageTop) * 0.08, w: d * 0.78, h: (stageBottom - stageTop) * 0.88 };
  out.push(...productLayer(ctx, input.products[0], box, "bottom"));
  const sh = subhead(ctx, m * 2, stageBottom + B * 0.01, W - 4 * m, shH, "center", pal.muted);
  if (sh) out.push(sh);
  out.push(cta(ctx, m, ctaY, W - 2 * m, "center"));
  out.push(...ft.layers);
  return out;
}

function editorialFrame(ctx: Ctx): Layer[] {
  const { W, H, B, m, o, pal, input, r } = ctx;
  const out: Layer[] = [];
  const hd = header(ctx, pal.ink);
  out.push(...hd.layers);
  const ruleY = hd.bottom + B * 0.03;
  out.push({ id: lid("shape"), type: "shape", name: "Top rule", shape: "line", role: "decor", x: m, y: ruleY, width: W - 2 * m, height: 0, fill: null, stroke: { color: pal.ink, width: Math.max(1.5, B * 0.002) } });
  const num = String((input.slideIndex ?? Math.floor(r() * 9)) + 1).padStart(2, "0");
  const label = input.copy.eyebrow ? `No. ${num} — ${input.copy.eyebrow}` : `No. ${num}`;
  out.push(
    text("Issue label", "label", {
      x: m,
      y: ruleY + B * 0.02,
      width: W - 2 * m,
      height: B * 0.035,
      text: label,
      fontFamily: ctx.body,
      fontWeight: 500,
      fontSize: B * 0.022,
      lineHeight: 1.1,
      letterSpacing: B * 0.002,
      uppercase: true,
      color: pal.muted,
      align: "left",
      maxLines: 1,
    }),
  );
  const ft = footer(ctx, pal.muted);
  if (o === "landscape") {
    out.push(rect("Colour block", W * 0.58, ruleY + B * 0.08, W * 0.42 - m, H - ruleY - B * 0.08 - m - B * 0.06, pal.panel, { radius: 0 }));
    out.push({ ...headline(ctx, m, ruleY + B * 0.08, W * 0.5, H * 0.42, "left", pal.ink, 0.95), fontFamily: "Instrument Serif", fontWeight: 400 });
    const sh = subhead(ctx, m, ruleY + B * 0.08 + H * 0.44, W * 0.46, H * 0.14, "left", pal.muted);
    if (sh) out.push(sh);
    out.push(...productLayer(ctx, input.products[0], { x: W * 0.55, y: ruleY + B * 0.04, w: W * 0.42 - m, h: H - ruleY - m - B * 0.12 }));
    out.push(ctaText(ctx, m, ft.top - B * 0.075, W * 0.5));
    out.push(...ft.layers.map((l) => ({ ...l, width: W * 0.5 })));
    return out;
  }
  const headTop = ruleY + B * 0.08;
  const headH = H * (o === "story" ? 0.22 : 0.27);
  out.push({ ...headline(ctx, m, headTop, W - 2 * m, headH, "left", pal.ink, 1.08), fontFamily: "Instrument Serif", fontWeight: 400 });
  const blockTop = headTop + headH + B * 0.02;
  const blockBottom = ft.top - B * 0.12;
  out.push(rect("Colour block", W * 0.38, blockTop + (blockBottom - blockTop) * 0.18, W * 0.62 - m, (blockBottom - blockTop) * 0.82, pal.panel));
  const sh = subhead(ctx, m, blockTop + B * 0.02, W * 0.3, (blockBottom - blockTop) * 0.6, "left", pal.muted);
  if (sh) out.push({ ...sh, fontSize: B * 0.027, maxLines: 6 });
  out.push(...productLayer(ctx, input.products[0], { x: W * 0.36, y: blockTop, w: W * 0.6 - m, h: blockBottom - blockTop - B * 0.02 }, "bottom"));
  out.push(ctaText(ctx, m, ft.top - B * 0.08, W - 2 * m));
  out.push(...ft.layers);
  return out;
}

/** Understated CTA used by editorial layouts: text with an arrow instead of a pill. */
function ctaText(ctx: Ctx, x: number, y: number, w: number): TextLayer {
  return text("Call to action", "cta", {
    x,
    y,
    width: w,
    height: ctx.B * 0.05,
    text: `${ctx.input.copy.cta}  →`,
    fontFamily: "Plus Jakarta Sans",
    fontWeight: 600,
    fontSize: ctx.B * 0.032,
    lineHeight: 1.1,
    color: ctx.pal.accent,
    align: "left",
    maxLines: 1,
  });
}

function featureList(ctx: Ctx): Layer[] {
  const { W, H, B, m, o, pal, input } = ctx;
  const out: Layer[] = [];
  const hd = header(ctx, pal.ink);
  const bullets = input.copy.bullets ?? [];
  const ft = footer(ctx, pal.muted);
  if (o === "landscape") {
    out.push(rect("Product panel", 0, 0, W * 0.42, H, pal.panelSoft));
    out.push(...productLayer(ctx, input.products[0], { x: m * 0.8, y: m * 1.2, w: W * 0.42 - m * 1.6, h: H - m * 2.4 }));
    const colX = W * 0.47;
    const colW = W - colX - m;
    out.push(...hd.layers.filter((l) => l.name !== "Parent company").map((l) => ({ ...l, x: colX })));
    out.push(headline(ctx, colX, hd.bottom + B * 0.04, colW, H * 0.24, "left", pal.ink, 0.72));
    out.push(...bulletList(ctx, colX, hd.bottom + B * 0.04 + H * 0.27, colW, H * 0.3, pal.ink, bullets));
    out.push(cta(ctx, colX, ft.top - ctaHeight(ctx) - B * 0.03, colW, "left"));
    out.push(...ft.layers.map((l) => ({ ...l, x: colX, width: colW })));
    return out;
  }
  out.push(...hd.layers);
  let y = hd.bottom + B * 0.05;
  const eb = eyebrow(ctx, m, y, W - 2 * m, "left", pal.accent);
  if (eb) {
    out.push(eb);
    y += B * 0.05;
  }
  const headH = H * (o === "story" ? 0.15 : 0.17);
  out.push(headline(ctx, m, y, W - 2 * m, headH, "left", pal.ink, 0.9));
  y += headH + B * 0.03;
  const ctaY = ft.top - ctaHeight(ctx) - B * 0.035;
  if (o === "story") {
    const prodH = (ctaY - y) * 0.5;
    out.push(rect("Product panel", m, y, W - 2 * m, prodH, pal.panelSoft, { radius: B * 0.03 }));
    out.push(...productLayer(ctx, input.products[0], { x: m * 2, y: y + m * 0.6, w: W - 4 * m, h: prodH - m * 1.2 }));
    out.push(...bulletList(ctx, m, y + prodH + B * 0.06, W - 2 * m, (ctaY - y - prodH) - B * 0.1, pal.ink, bullets));
  } else {
    const areaH = ctaY - y - B * 0.03;
    out.push(rect("Product panel", m, y, W * 0.44, areaH, pal.panelSoft, { radius: B * 0.03 }));
    out.push(...productLayer(ctx, input.products[0], { x: m * 1.6, y: y + m * 0.6, w: W * 0.44 - m * 1.2, h: areaH - m * 1.2 }));
    out.push(...bulletList(ctx, W * 0.44 + m * 1.6, y + B * 0.02, W - (W * 0.44 + m * 2.6), areaH - B * 0.02, pal.ink, bullets));
  }
  out.push(cta(ctx, m, ctaY, W * 0.7, "left"));
  out.push(...ft.layers);
  return out;
}

function promoBand(ctx: Ctx): Layer[] {
  const { W, H, B, m, o, pal, input } = ctx;
  const out: Layer[] = [];
  const hd = header(ctx, pal.ink);
  // In landscape the right half is the accent band, where the small parent label would be unreadable.
  out.push(...hd.layers.filter((l) => !(o === "landscape" && l.name === "Parent company")));
  const ft = footer(ctx, pal.muted);
  const ctaY = ft.top - ctaHeight(ctx) - B * 0.035;
  out.push({
    id: lid("shape"),
    type: "shape",
    name: "Diagonal band",
    shape: "path",
    role: "decor",
    x: 0,
    y: o === "landscape" ? 0 : H * 0.42,
    width: W,
    height: o === "landscape" ? H : H * 0.36,
    fill: { type: "solid", color: pal.accent },
    path: o === "landscape" ? "M62 0 L100 0 L100 100 L42 100 Z" : "M0 30 L100 0 L100 70 L0 100 Z",
    opacity: 0.95,
  });
  const upper = { uppercase: true, letterSpacing: -1 };
  if (o === "landscape") {
    out.push({ ...headline(ctx, m, hd.bottom + B * 0.06, W * 0.5 - m * 1.4, H * 0.46, "left", pal.ink, 0.95), ...upper });
    out.push(...productLayer(ctx, input.products[0], { x: W * 0.5, y: m, w: W * 0.5 - m, h: H - 2 * m }));
    out.push(cta(ctx, m, ft.top - ctaHeight(ctx) - B * 0.04, W * 0.45, "left", "#FFFFFF", input.brand.colors.ink));
    out.push(...ft.layers.map((l) => ({ ...l, width: W * 0.5 })));
  } else {
    const headTop = hd.bottom + B * 0.05;
    const badgeRoom = input.copy.badge ? B * 0.23 : 0;
    out.push({ ...headline(ctx, m, headTop, W - 2 * m - badgeRoom, H * (o === "story" ? 0.2 : 0.24), "left", pal.ink, 1.05), ...upper });
    const box = { x: m, y: H * 0.36, w: W - 2 * m, h: ctaY - H * 0.36 - B * 0.03 };
    out.push(...productLayer(ctx, input.products[0], box));
    out.push(cta(ctx, m, ctaY, W - 2 * m, "left", "#FFFFFF", input.brand.colors.ink));
    out.push(...ft.layers);
  }
  if (input.copy.badge) {
    const d = B * 0.2;
    // Landscape: bottom of the text column, so the badge never covers the product photo.
    const bx = o === "landscape" ? W * 0.5 - m * 1.4 - d : W - m - d;
    const by = o === "landscape" ? H - m - d - B * 0.02 : hd.bottom + B * 0.02;
    out.push(ellipse("Badge", bx, by, d, d, "#FFFFFF"));
    out.push(
      text("Badge text", "badge", {
        x: bx + d * 0.12,
        y: by,
        width: d * 0.76,
        height: d,
        text: input.copy.badge,
        fontFamily: "Plus Jakarta Sans",
        fontWeight: 800,
        fontSize: d * 0.2,
        minFontSize: d * 0.12,
        lineHeight: 1,
        uppercase: true,
        color: input.brand.colors.ink,
        align: "center",
        verticalAlign: "middle",
        maxLines: 3,
      }),
    );
  }
  return out;
}

function comparison(ctx: Ctx): Layer[] {
  const { W, H, B, m, o, pal, input } = ctx;
  const out: Layer[] = [];
  const hd = header(ctx, pal.ink);
  out.push(...hd.layers);
  const ft = footer(ctx, pal.muted, "center");
  const headTop = hd.bottom + B * 0.04;
  const headH = H * (o === "landscape" ? 0.2 : 0.14);
  out.push(headline(ctx, m, headTop, W - 2 * m, headH, "center", pal.ink, o === "landscape" ? 0.62 : 0.78));
  const top = headTop + headH + B * 0.03;
  const bottom = ft.top - B * 0.04;
  const gap = B * 0.04;
  const colW = (W - 2 * m - gap) / 2;
  const columns = input.copy.columns ?? input.products.slice(0, 2).map((p) => ({ title: p.name, points: [] }));
  for (let i = 0; i < 2; i++) {
    const x = m + i * (colW + gap);
    const p = input.products[i];
    const col = columns[i] ?? { title: p?.name ?? "", points: [] };
    out.push(rect(`Column ${i + 1} panel`, x, top, colW, bottom - top, i === 0 ? pal.panelSoft : mix(pal.panelSoft, pal.bg, 0.4), { radius: B * 0.03 }));
    const prodH = (bottom - top) * (o === "landscape" ? 0.58 : 0.48);
    out.push(...productLayer(ctx, p, { x: x + colW * 0.12, y: top + B * 0.03, w: colW * 0.76, h: prodH }));
    const ty = top + prodH + B * 0.05;
    out.push(
      text(`Column ${i + 1} title`, "subhead", {
        x: x + B * 0.03,
        y: ty,
        width: colW - B * 0.06,
        height: B * 0.09,
        text: col.title,
        fontFamily: "Plus Jakarta Sans",
        fontWeight: 800,
        fontSize: B * 0.034,
        minFontSize: B * 0.022,
        lineHeight: 1.1,
        color: pal.ink,
        align: "left",
        maxLines: 2,
      }),
    );
    out.push(...bulletList(ctx, x + B * 0.03, ty + B * 0.1, colW - B * 0.06, bottom - ty - B * 0.12, pal.ink, col.points));
  }
  const d = B * 0.09;
  out.push(ellipse("VS badge", W / 2 - d / 2, top + (bottom - top) * 0.25, d, d, pal.accent));
  out.push(
    text("VS label", "badge", {
      x: W / 2 - d / 2,
      y: top + (bottom - top) * 0.25,
      width: d,
      height: d,
      text: "vs",
      fontFamily: "Plus Jakarta Sans",
      fontWeight: 800,
      fontSize: d * 0.36,
      lineHeight: 1,
      color: pal.ctaInk,
      align: "center",
      verticalAlign: "middle",
      maxLines: 1,
    }),
  );
  out.push(...ft.layers);
  return out;
}

function eduCard(ctx: Ctx): Layer[] {
  const { W, H, B, m, o, pal, input } = ctx;
  const out: Layer[] = [];
  const hd = header(ctx, pal.ink);
  out.push(...hd.layers);
  const ft = footer(ctx, pal.muted);
  const idx = (input.slideIndex ?? 0) + 1;
  const total = input.slideCount ?? 1;
  const numSize = B * (o === "landscape" ? 0.2 : 0.22);
  const top = hd.bottom + B * 0.05;
  const textW = o === "landscape" ? W * 0.55 : W - 2 * m;
  out.push(
    text("Step number", "badge", {
      x: m,
      y: top,
      width: textW,
      height: numSize,
      text: String(idx).padStart(2, "0"),
      fontFamily: "Instrument Serif",
      fontWeight: 700,
      fontSize: numSize,
      lineHeight: 1,
      color: pal.accent,
      align: "left",
      maxLines: 1,
    }),
  );
  let y = top + numSize + B * 0.02;
  const headH = H * (o === "landscape" ? 0.24 : 0.16);
  out.push(headline(ctx, m, y, textW, headH, "left", pal.ink, 0.78));
  y += headH + B * 0.02;
  const bodySize = B * 0.032;
  if (input.copy.subhead) {
    const bodyH = o === "landscape" ? H * 0.22 : H * 0.18;
    out.push(
      text("Body", "body", {
        x: m,
        y,
        width: textW,
        height: bodyH,
        text: input.copy.subhead,
        fontFamily: ctx.body,
        fontWeight: 400,
        fontSize: bodySize,
        minFontSize: bodySize * 0.75,
        lineHeight: 1.4,
        color: pal.muted,
        align: "left",
        maxLines: 6,
      }),
    );
    y += bodyH + B * 0.02;
  }
  if (input.copy.bullets?.length && o !== "landscape") {
    const listH = Math.min(B * 0.3, ft.top - y - B * 0.35);
    if (listH > B * 0.12) {
      out.push(...bulletList(ctx, m, y, textW, listH, pal.ink, input.copy.bullets));
      y += listH;
    }
  }
  // Product thumbnail anchored bottom-right.
  const thumb = o === "landscape" ? { x: W * 0.6, y: m, w: W * 0.4 - m, h: H - 2 * m } : { x: W * 0.4, y: Math.max(y, H * 0.5), w: W * 0.6 - m, h: ft.top - B * 0.08 - Math.max(y, H * 0.5) };
  if (thumb.h > B * 0.15) {
    out.push(ellipse("Thumb circle", thumb.x + thumb.w * 0.1, thumb.y + thumb.h * 0.1, Math.min(thumb.w, thumb.h) * 0.9, Math.min(thumb.w, thumb.h) * 0.9, pal.panelSoft));
    out.push(...productLayer(ctx, input.products[0], thumb, "bottom"));
  }
  if (total > 1) {
    const dot = B * 0.014;
    const gap = dot * 1.4;
    const startX = m;
    for (let i = 0; i < total; i++) {
      out.push(
        rect(`Progress ${i + 1}`, startX + i * (dot + gap) + (i > idx - 1 ? dot * 1.5 : 0), ft.top - B * 0.05, i === idx - 1 ? dot * 2.5 : dot, dot, i === idx - 1 ? pal.accent : mix(pal.muted, pal.bg, 0.5), { radius: dot / 2 }),
      );
    }
  }
  out.push(...ft.layers);
  return out;
}

function ctaEnd(ctx: Ctx): Layer[] {
  const { W, H, B, m, o, input } = ctx;
  const c = input.brand.colors;
  const pal = { ...ctx.pal, bg: c.primary, ink: "#FFFFFF", muted: mix("#FFFFFF", c.primary, 0.25), dark: true };
  const local: Ctx = { ...ctx, pal };
  const out: Layer[] = [rect("Background", 0, 0, W, H, c.primary, { role: "background" })];
  out.push(ellipse("Accent circle", W * 0.55, H * 0.55, W * 0.8, W * 0.8, mix(c.primary, "#FFFFFF", 0.08)));
  out.push(...header(local, "#FFFFFF").layers);
  const top = H * (o === "landscape" ? 0.25 : 0.24);
  const textW = o === "landscape" ? W * 0.55 : W - 2 * m;
  out.push(headline(local, m, top, textW, H * (o === "landscape" ? 0.3 : 0.2), "left", "#FFFFFF", 0.95));
  const lines = [`Web  ${input.contact.website}`, `Email  ${input.contact.email}`, `Call  ${input.contact.phone}`];
  const listTop = top + H * (o === "landscape" ? 0.33 : 0.23);
  lines.forEach((line, i) =>
    out.push(
      text(`Contact line ${i + 1}`, "contact", {
        x: m,
        y: listTop + i * B * 0.065,
        width: textW,
        height: B * 0.055,
        text: line,
        fontFamily: ctx.body,
        fontWeight: 500,
        fontSize: B * 0.034,
        minFontSize: B * 0.024,
        lineHeight: 1.2,
        color: "#FFFFFF",
        align: "left",
        maxLines: 1,
      }),
    ),
  );
  out.push(cta(local, m, listTop + B * 0.24, textW, "left", c.accent, bestText(c.accent, ["#FFFFFF", c.ink])));
  const box = o === "landscape" ? { x: W * 0.6, y: m, w: W * 0.4 - m, h: H - 2 * m } : { x: W * 0.4, y: H * 0.62, w: W * 0.6 - m, h: H * 0.34 - m };
  out.push(...productLayer(local, input.products[0], box, "bottom"));
  return out;
}

const LAYOUTS: Record<LayoutKey, (ctx: Ctx) => Layer[]> = {
  hero_split: heroSplit,
  centered_stage: centeredStage,
  editorial_frame: editorialFrame,
  feature_list: featureList,
  promo_band: promoBand,
  comparison,
  edu_card: eduCard,
  cta_end: ctaEnd,
};

export function composeDesign(input: ComposeInput): DesignDoc {
  const fmt = FORMATS[input.format];
  const W = fmt.width;
  const H = fmt.height;
  const o = orientationOf(W, H);
  const B = Math.min(W, H);
  const pal = stylePalette(input.brand, input.style);
  const layout: LayoutKey = input.layout === "comparison" && input.products.length < 2 ? "feature_list" : input.layout;
  const m0 = Math.round(B * (o === "landscape" ? 0.09 : 0.074));
  const ctx: Ctx = {
    top: o === "story" ? 250 : m0,
    bottom: o === "story" ? 340 : m0,
    W,
    H,
    B,
    m: m0,
    o,
    pal,
    r: rng(input.seed),
    input,
    display: input.style === "editorial" || input.style === "minimal_premium" ? "Instrument Serif" : input.brand.typography.display,
    body: input.brand.typography.body,
    reduced: input.textDensity === "reduced",
  };
  const layers = layout === "cta_end" ? ctaEnd(ctx) : [...backgroundLayers(ctx), ...LAYOUTS[layout](ctx)];
  return {
    version: 1,
    format: input.format,
    width: W,
    height: H,
    style: input.style,
    layout,
    brand: input.brand.key,
    palette: input.brand.colors,
    layers: layers.filter(Boolean),
    meta: {
      seed: input.seed,
      productIds: input.products.map((p) => p.id),
      backgroundAssetId: input.backgroundAssetId ?? null,
      slideIndex: input.slideIndex,
      slideCount: input.slideCount,
    },
  };
}
