import { Resvg } from "@resvg/resvg-js";
import sharp from "sharp";
import type { DesignDoc } from "../types";
import { fontFilePaths, serverMeasurer } from "./fonts-server";
import { renderSvg } from "./render-svg";

export type AssetLoader = (assetId: string) => Promise<{ data: Buffer; mimeType: string } | null>;

/** Embeds every referenced image as a data URI so resvg needs no network. */
export async function svgForExport(doc: DesignDoc, load: AssetLoader): Promise<string> {
  const ids = new Set<string>();
  for (const l of doc.layers) if (l.type === "image" && !l.hidden) ids.add(l.assetId);
  const hrefs = new Map<string, string>();
  await Promise.all(
    [...ids].map(async (id) => {
      const a = await load(id);
      if (a) hrefs.set(id, `data:${a.mimeType};base64,${a.data.toString("base64")}`);
    }),
  );
  return renderSvg(doc, { measurer: serverMeasurer(), resolveImage: (id) => hrefs.get(id) ?? null });
}

export async function renderDesignPng(doc: DesignDoc, load: AssetLoader, scale = 1): Promise<Buffer> {
  const svg = await svgForExport(doc, load);
  const resvg = new Resvg(svg, {
    fitTo: { mode: "width", value: Math.round(doc.width * scale) },
    font: { fontFiles: fontFilePaths(), loadSystemFonts: false, defaultFontFamily: "Inter" },
    imageRendering: 0,
    shapeRendering: 2,
    textRendering: 2,
  });
  return Buffer.from(resvg.render().asPng());
}

export async function toJpeg(png: Buffer, quality = 90) {
  return sharp(png).flatten({ background: "#ffffff" }).jpeg({ quality, mozjpeg: true }).toBuffer();
}
