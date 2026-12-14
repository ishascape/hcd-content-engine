import type { QAIssue } from "../types";
import { factCorpus, type ProductFacts } from "./facts";

/**
 * Rule-based claim guard. It runs on every generated post whether or not an
 * LLM is configured, and cannot be switched off by a prompt.
 *
 * A risky phrase is allowed only if the same phrase appears in the verified
 * product facts. Otherwise it is reported as a blocker or warning.
 */
interface ClaimRule {
  code: string;
  pattern: RegExp;
  severity: "blocker" | "warning";
  message: string;
  /** If set, the phrase is allowed when the fact corpus matches this. */
  groundedBy?: RegExp;
}

const RULES: ClaimRule[] = [
  { code: "cert", pattern: /\b(iso\s?\d{3,5}(:\d{4})?|ce[- ]marked|ce mark|fda|kebs|en\s?\d{3,5}|astm\s?[a-z]?\d+|cgsb|certified|certification|accredited|approved by)\b/i, severity: "blocker", message: "Mentions a certification or standard that is not verified on the product record." },
  { code: "sterile", pattern: /(?<!non[\s-]?)\bsterile\b/i, severity: "blocker", message: "Says 'sterile' but the product record does not confirm it.", groundedBy: /(?<!non[\s-]?)sterile[^a-z\n]*yes|[–-] sterile\b|^sterile\b/im },
  { code: "clinical", pattern: /\b(kills?|eliminates?|prevents? (infection|disease|the spread)|protects? (you )?(against|from) (virus|viruses|bacteria|germs|infection|covid)|anti[- ]?(viral|bacterial|microbial)|germ[- ]?free|infection[- ]?(free|proof)|cures?|heals?)\b/i, severity: "blocker", message: "Clinical or health-outcome claim. These are not allowed unless verified." },
  { code: "absolute", pattern: /\b(100\s?%|guarantee[sd]?|zero risk|risk[- ]free|never (fails?|tears?|leaks?)|unbreakable|tear[- ]proof|leak[- ]proof)\b/i, severity: "blocker", message: "Absolute or guaranteed performance claim." },
  { code: "superlative", pattern: /\b(best|no\.?\s?1|number one|#1|leading|cheapest|lowest price|top[- ]rated|world[- ]class|unbeatable)\b/i, severity: "warning", message: "Unsubstantiated superlative. Remove it or provide evidence." },
  { code: "grade", pattern: /\b(medical|hospital|surgical|food|clinical)[- ]grade\b/i, severity: "warning", message: "'…-grade' implies a standard. Use only if the product record states it.", groundedBy: /(medical|hospital|surgical|food|clinical)[- ]grade/i },
  { code: "price", pattern: /\b(ksh|kes|kshs)\b|\d[\d,]*\s?\/=|\bpric(e|es|ed|ing)\b|\bcosts? (only|just|from)\b|\bcheap(est)?\b|\b\d+\s?%\s?off\b|\bdiscount|\bsale\b|\bfree (delivery|shipping)\b/i, severity: "blocker", message: "Mentions a price, discount or offer. HealthCare Direct never publishes pricing." },
  { code: "availability", pattern: /\b(in stock|available now|ready stock|limited stock|while stocks last|same[- ]day delivery|next[- ]day delivery)\b/i, severity: "blocker", message: "States availability or delivery terms that are not on the product record.", groundedBy: /\b(in stock|limited)\b/i },
  { code: "endorsement", pattern: /\b(doctors? recommend|recommended by|trusted by \d|used by (top|leading|most)|testimonial|as seen in)\b|["“][^"”]{12,}["”]\s?[-–—]\s?[A-Z]/i, severity: "blocker", message: "Endorsement or testimonial that HealthCare Direct has not supplied." },
  { code: "latex_free", pattern: /\blatex[- ]free\b/i, severity: "warning", message: "'Latex-free' is a health-relevant claim. Confirm it is on the product record.", groundedBy: /latex[- ]free|nitrile|polythene|\bpe\b|vinyl|pvc|cotton|leather/i },
  { code: "powder_free", pattern: /\bpowder[- ]free\b/i, severity: "blocker", message: "Says 'powder-free' but the product record does not.", groundedBy: /powder[- ]free/i },
];

const SENSITIVE: { pattern: RegExp; message: string }[] = [
  { pattern: /\b(embarrass\w*|shame\w*|humiliat\w*|accidents?|smell\w*|odou?r|wet yourself|lose control|old age|elderly problem)\b/i, message: "Wording may be undignified for continence products. Keep messaging respectful." },
  { pattern: /\b(deadly|die|death|outbreak|pandemic|epidemic|don't risk|scared|afraid|danger(ous)?)\b/i, message: "Fear-based wording. Prefer practical, positive messaging." },
];

const BRITISH: [RegExp, string][] = [
  [/\bcolor(s|ed|ful)?\b/i, "colour"],
  [/\bcenter(s|ed)?\b/i, "centre"],
  [/\bgray\b/i, "grey"],
  [/\bfiber(s)?\b/i, "fibre"],
  [/\bfavorite(s)?\b/i, "favourite"],
  [/\borganiz(e|ed|ation|ing)\b/i, "organis-"],
  [/\bsteriliz(e|ed|ation)\b/i, "sterilis-"],
  [/\bcatalog\b/i, "catalogue"],
  [/\bdefense\b/i, "defence"],
  [/\blicense\b/i, "licence (noun)"],
  [/\bprogram\b/i, "programme"],
  [/\bjewelry\b/i, "jewellery"],
  [/\baluminum\b/i, "aluminium"],
  [/\bliter(s)?\b/i, "litre"],
  [/\bcustomiz(e|ed|ation)\b/i, "customis-"],
  [/\boptimiz(e|ed|ation)\b/i, "optimis-"],
];

export interface TextUnit {
  where: string;
  text: string;
}

export function checkClaims(units: TextUnit[], facts: ProductFacts[], opts: { sensitive?: boolean } = {}): QAIssue[] {
  const corpus = factCorpus(facts);
  const issues: QAIssue[] = [];
  for (const u of units) {
    if (!u.text) continue;
    for (const rule of RULES) {
      const m = u.text.match(rule.pattern);
      if (!m) continue;
      const phrase = m[0].toLowerCase();
      const grounded = rule.groundedBy ? rule.groundedBy.test(corpus) : corpus.includes(phrase);
      if (grounded) continue;
      issues.push({ severity: rule.severity, code: `claim.${rule.code}`, message: `${u.where}: “${m[0]}”. ${rule.message}` });
    }
    if (opts.sensitive) {
      for (const s of SENSITIVE) {
        const m = u.text.match(s.pattern);
        if (m) issues.push({ severity: "warning", code: "tone.sensitive", message: `${u.where}: “${m[0]}”. ${s.message}` });
      }
    } else {
      const fear = SENSITIVE[1];
      const m = u.text.match(fear.pattern);
      if (m) issues.push({ severity: "warning", code: "tone.fear", message: `${u.where}: “${m[0]}”. ${fear.message}` });
    }
    for (const [re, uk] of BRITISH) {
      const m = u.text.match(re);
      if (m) issues.push({ severity: "warning", code: "spelling.us", message: `${u.where}: “${m[0]}” is US spelling. Use ${uk}.` });
    }
    if (/\S {2,}\S/.test(u.text.replace(/ +(→|·) */g, " "))) {
      issues.push({ severity: "info", code: "spelling.spaces", message: `${u.where}: contains double spaces.` });
    }
    if (/\b(\w+)\s+\1\b/i.test(u.text)) issues.push({ severity: "warning", code: "spelling.repeat", message: `${u.where}: repeated word.` });
  }
  return issues;
}

/** True when a bullet is supported by one of the verified claims or specs. */
export function bulletSupported(bullet: string, facts: ProductFacts[]): boolean {
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter((w) => w.length > 2);
  const b = new Set(norm(bullet));
  if (b.size === 0) return true;
  const sources = facts.flatMap((f) => [...f.claims, ...f.specifications.map((s) => `${s.label} ${s.value}`), ...f.applications, f.category, f.name]);
  return sources.some((src) => {
    const s = new Set(norm(src));
    let hit = 0;
    for (const w of b) if (s.has(w)) hit++;
    return hit / b.size >= 0.5;
  });
}
