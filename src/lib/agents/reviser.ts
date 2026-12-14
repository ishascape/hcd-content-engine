import type { LLMProvider, LLMUsage } from "../ai/llm";
import type { CreativeStyle, LayoutKey } from "../types";
import { detectAudiences, type AgentContext } from "./context";
import { RevisionSchema, type Revision, type RevisionOp } from "./schemas";

const STYLE_WORDS: [RegExp, CreativeStyle][] = [
  [/\bindustrial|technical|rugged/i, "industrial"],
  [/\bclinical|medical look|hospital look/i, "clinical"],
  [/\beditorial|magazine/i, "editorial"],
  [/\blifestyle|warm|human/i, "lifestyle"],
  [/\bpromotional|bold|punchy|louder/i, "promotional"],
  [/\beducational|explain/i, "educational"],
  [/\bminimal|clean|simple/i, "minimal_premium"],
];

const LAYOUT_WORDS: [RegExp, LayoutKey][] = [
  [/centr(e|ed) (the )?product|centre stage|center stage/i, "centered_stage"],
  [/split|side[- ]by[- ]side text/i, "hero_split"],
  [/bullet|feature list|list the features/i, "feature_list"],
  [/band|diagonal/i, "promo_band"],
];

/** Keyword reviser used in demo mode. */
export function demoRevision(ctx: AgentContext, instruction: string): Revision {
  const t = instruction.toLowerCase();
  const ops: RevisionOp[] = [];
  const notes: string[] = [];

  if (/(larger|bigger|increase|more prominent|enlarge)/.test(t) && /product|glove|box|image|photo|item/.test(t)) {
    ops.push({ op: "scale_product", factor: /much|a lot|significantly/.test(t) ? 1.35 : 1.18 });
    notes.push("enlarge the product");
  } else if (/(smaller|reduce the product|shrink)/.test(t) && /product|glove|box|image|photo/.test(t)) {
    ops.push({ op: "scale_product", factor: 0.85 });
    notes.push("make the product smaller");
  }
  if (/premium|luxur|high[- ]end|sophisticat|elegant|upmarket/.test(t)) {
    ops.push({ op: "premium" });
    notes.push("give it a quieter, more premium look");
  }
  if (/(clutter|busy|simplif|cleaner)/.test(t)) {
    ops.push({ op: "set_background", mode: "remove_decor", color: null });
    ops.push({ op: "reduce_text" });
    notes.push("remove decoration and trim the text");
  } else if (/(less|reduce|fewer|shorter|cut)( the)? (text|words|copy)|too much text|less wordy/.test(t)) {
    ops.push({ op: "reduce_text" });
    notes.push("reduce the amount of text");
  }
  const bg = t.match(/remove (the )?(\w+ )?background|(plain|white|neutral|solid) background|no background/);
  if (bg) {
    const white = /white/.test(t);
    ops.push({ op: "set_background", mode: "solid", color: white ? "#FFFFFF" : null });
    notes.push(white ? "use a plain white background" : "use a plain background");
  }
  if (/generat\w* (a )?(scene|background)|lifestyle background|photo background/.test(t)) {
    ops.push({ op: "set_background", mode: "generated", color: null });
    notes.push("add a generated background scene");
  }
  if (!ops.some((o) => o.op === "premium")) {
    for (const [re, style] of STYLE_WORDS) {
      if (re.test(t) && /(look|style|feel|more|make it|switch)/.test(t)) {
        ops.push({ op: "set_style", style });
        notes.push(`switch to the ${style.replace(/_/g, " ")} style`);
        break;
      }
    }
  }
  for (const [re, layout] of LAYOUT_WORDS) {
    if (re.test(t)) {
      ops.push({ op: "set_layout", layout });
      notes.push(`use the ${layout.replace(/_/g, " ")} layout`);
      break;
    }
  }
  const variations = t.match(/(\d+|two|three|four)\s+(variations|versions|alternatives|options)/);
  if (variations || /\bvariation|alternative version/.test(t)) {
    const n = variations ? ({ two: 2, three: 3, four: 4 } as Record<string, number>)[variations[1]] ?? Number(variations[1]) : 1;
    ops.push({ op: "variations", count: Math.min(4, Math.max(1, n || 1)) });
    notes.push(`create ${n || 1} variation${n === 1 ? "" : "s"}`);
  }
  const quoted = instruction.match(/headline (to|as|:)\s*["“']([^"”']+)["”']/i);
  if (quoted) {
    ops.push({ op: "set_text", role: "headline", text: quoted[2] });
    notes.push("change the headline");
  }
  const cta = instruction.match(/(cta|call to action|button) (to|as|:)\s*["“']([^"”']+)["”']/i);
  if (cta) {
    ops.push({ op: "set_text", role: "cta", text: cta[3] });
    notes.push("change the call to action");
  }
  if (/replace|swap|use .* instead|change the product/.test(t)) {
    const match = ctx.products.find((p) => t.includes(p.shortName.toLowerCase()) || t.includes(p.name.toLowerCase()));
    if (match) {
      ops.push({ op: "replace_product", productId: match.id });
      notes.push(`replace the product with ${match.shortName}`);
    }
  }
  if (/target|aim (it )?at|for .* (rather|instead)|audience|rather than/.test(t)) {
    const target = t.split(/rather than|instead of/)[0];
    const audiences = detectAudiences(target);
    if (audiences.length) {
      ops.push({ op: "rewrite_copy", audience: audiences[0], instruction });
      notes.push(`rewrite the copy for ${audiences[0].toLowerCase()}`);
    }
  }
  if (ops.length === 0) {
    ops.push({ op: "rewrite_copy", audience: null, instruction });
    notes.push("rewrite the copy following your note");
  }
  return { summary: `I'll ${notes.join(", ")}.`, ops };
}

export async function runReviser(ctx: AgentContext, instruction: string, current: unknown, llm: LLMProvider | null): Promise<{ revision: Revision; usage: LLMUsage | null }> {
  if (!llm) return { revision: demoRevision(ctx, instruction), usage: null };
  const system = `You turn a marketing manager's revision request into structured edit operations on an existing social media design.
Prefer the smallest set of operations that keeps the existing composition. Only use "set_layout" or "set_style" when the request asks for a different look.
Use "rewrite_copy" when the audience or message changes. Use "variations" only when asked for alternatives. Product ids must come from the list.`;
  const prompt = `Request: """${instruction}"""

Current post:
${JSON.stringify(current, null, 2)}

Available products: ${JSON.stringify(ctx.products.map((p) => ({ id: p.id, name: p.name })))}`;
  const { data, usage } = await llm.generate({ agent: "reviser", system, prompt, schema: RevisionSchema, maxTokens: 4000 });
  return { revision: data, usage };
}
