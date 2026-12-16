import fs from "node:fs";
import path from "node:path";
import config from "../config.json" with { type: "json" };
import { isRetailPromo } from "./unbiased.js";

const DATA = path.join("data", "topics.json");
const OUT = path.join("data", "scripts.json");

const CTA = `Follow ${config.brand} for daily tech intel.`;

function niceness(s) {
  return String(s).replace(/\s+/g, " ").trim();
}

function shorten(s, n) {
  const v = niceness(s);
  return v.length <= n ? v : v.slice(0, n - 1).trimEnd() + "…";
}

function slug(s) {
  return (
    String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60).replace(/-+$/g, "") || "topic"
  );
}

function phraseCut(s, n) {
  const v = niceness(s);
  if (v.length <= n) return v;
  let cut = v.slice(0, n);
  const sp = cut.lastIndexOf(" ");
  if (sp > n * 0.5) cut = cut.slice(0, sp);
  return cut.replace(/[,\-–—:]+$/, "").trimEnd().replace(/\s+(and|or|the|a|an|to|of|in|on)$/i, "").replace(/[,\-–—:]+$/, "").trimEnd();
}

function buildDeck(topic, index) {
  const raw = niceness(topic.title || topic);
  const sentences = String(topic.snippet || raw)
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const longForm = sentences.length >= 3 ? sentences : null;
  const nicheTag = String(topic.nicheId || "tech").replace(/\s+/g, "").toLowerCase();

  // Viral hook: bold ≤10-word punch first (stat kept whole), full headline
  // as the second line for search keywords — never mid-word cut.
  const hook = phraseCut(raw, 60);

  const bodyPoints = longForm
    ? longForm.map((s) => shorten(s, 88)).filter((s) => !isRetailPromo(s))
    : [
        shorten(`Here's why people can't stop talking about: ${raw}`, 88),
        shorten(`One quick breakdown, no fluff — ${raw}.`, 80),
        shorten(`The single takeaway from the ${topic.nicheId || "tech"} world today.`, 88)
      ];

  const slides = [{ text: hook, kind: "hook" }];
  bodyPoints.forEach((b) => slides.push({ text: b, kind: "body" }));
  slides.push({ text: CTA, kind: "cta" });

  return {
    id: slug(raw),
    niche: topic.nicheId || "",
    href: topic.link || "",
    image: topic.image || "",
    title: shorten(raw, 70),
    description: `Automated ${config.brand} short on ${raw}. #shorts #tech #${nicheTag}`,
    slides
  };
}

export function loadTopics() {
  if (fs.existsSync(DATA)) return JSON.parse(fs.readFileSync(DATA, "utf8"));
  return [];
}

function pickSpread(items, count) {
  const groups = new Map();
  items.forEach((it) => {
    if (!groups.has(it.nicheId)) groups.set(it.nicheId, []);
    groups.get(it.nicheId).push(it);
  });
  const keys = [...groups.keys()];
  const out = [];
  let gi = 0;
  for (let i = 0; i < count; i++) {
    if (!keys.length) break;
    const k = keys[gi % keys.length];
    const g = groups.get(k);
    if (!g || !g.length) {
      keys.splice(keys.indexOf(k), 1);
      continue;
    }
    const idx = Math.floor(Math.random() * g.length);
    out.push(g.splice(idx, 1)[0]);
    if (!g.length) keys.splice(keys.indexOf(k), 1);
    gi++;
  }
  return out;
}

export function generate(count) {
  const data = loadTopics();
  if (!Array.isArray(data)) return [];
  const flat = data.flatMap((g) =>
    (g.items || []).map((it) => ({ ...it, nicheId: g.nicheId }))
  );
  if (!flat.length) return [];
  const decks = pickSpread(flat, count).map((t, i) => buildDeck(t, i + 1));
  fs.mkdirSync("data", { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(decks, null, 2));
  return decks;
}

// ---- daily Instagram Reel ---------------------------------------------------

const BLEED_KEYS = [
  "ai", "gpt", "model", "agent", "neural", "quantum", "chip", "robot",
  "fusion", "gpu", "llm", "transformer", "breakthrough", "opens",
  "openai", "anthropic", "nvidia", "robotics", "deepmind", "gemini",
  "compute", "satellite", "6g", "bionic", "biotech", "framework", "runtime",
  "iphone", "macbook", "m-series", "laptop",
  "galaxy", "pixel", "fold", "smartphone", "npu", "tpu", "ai pc", "copilot",
  "soc", "battery", "display", "tablet", "smartwatch", "ssd", "concept",
  "teardown", "leak", "launches", "gadget", "wearable", "router"
];
// Word-boundary matching: substring hits like "ai" inside "details" must not score.
const BLEED_RE = BLEED_KEYS.map((k) => new RegExp(`\\b${k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`));

const RELEVANCE_KEYS = [
  "iphone", "windows", "macbook", "laptop", "password", "update", "battery",
  "router", "wifi", "wi-fi", "email", "inbox", "security", "phone", "android",
  "charge", "backup", "2fa", "spam", "phishing", "don't", "never", "stop", "fix", "free"
];

// Announcement-only stories (launch dates, leaks, rumours) have no Monday-
// morning action and die in distribution; penalize them hard so any real
// fix/risk story outranks them (Motorola Razr leak, Dec 16; Gurman, Dec 15).
const LAUNCH_PENALTY_KEYS = [
  "launch date", "launches", "leak", "rumour", "rumor", "unveil", "teas",
  "expected to", "coming soon"
];

export function pickReelTopic(flat, exclTitles = []) {
  if (!flat.length) return null;
  // Never re-run a recent prior build day's reel topics — a repeat reel reads
  // as a broken loop. Remember BOTH reels of 2-reel days (the old guard only
  // kept the last rendered file, so Dec 12 reel 1 re-ran Dec 11's HomeView).
  const prevTitles = previousReelTitles();
  const prevKeys = prevTitles.map((p) => normKey(p).slice(0, 24)).filter(Boolean);
  const clean = flat.filter(
    (t) => !isRetailPromo((t.title || "") + " " + (t.snippet || ""))
  );
  if (clean.length) flat = clean;
  // Hard-exclude same-day picks (second reel) + recent prior reels.
  // Normalized matching: slug text ("homeview 27 3...") must match raw titles
  // ("HomeView 27.3...") — punctuation differences used to defeat includes().
  const excl = [...(Array.isArray(exclTitles) ? exclTitles : [exclTitles]), ...prevTitles]
    .filter(Boolean)
    .map((t) => normKey(t).slice(0, 24))
    .filter(Boolean);
  if (excl.length) {
    const kept = flat.filter((t) => !excl.some((x) => normKey(t.title).includes(x)));
    if (kept.length) flat = kept;
  }
  const score = (t) => {
    const s = (t.title + " " + (t.snippet || "") + " " + (t.nicheId || "")).toLowerCase();
    if (prevKeys.length && prevKeys.some((k) => normKey(s).includes(k))) return -1;
    let sc = 0;
    for (const r of BLEED_RE) if (r.test(s)) sc += 5;
    // Avatar relevance (Dec 15): the HomeView reel (3 views, 1.85s watch)
    // proved obscure-product news dies. Topics touching devices/accounts
    // the audience actually owns outrank launch filler.
    for (const k of RELEVANCE_KEYS) if (s.includes(k)) sc += 3;
    for (const k of LAUNCH_PENALTY_KEYS) if (s.includes(k)) sc -= 10;
    if (/\bnew\b[^.]{0,30}\b(iphone|ipad|galaxy|pixel|macbook|razr)s?\b/.test(s)) sc -= 10;
    // Fix-first (Dec 2026): reels that teach a fix/risk outrank launch news.
    sc += ({ "it-support": 4, security: 3, hardware: 3, ai: 2, gadgets: 1, apple: 1, "cloud-devops": 1 }[t.nicheId] || 0);
    if (t.pubDate) {
      const days = (new Date() - new Date(t.pubDate)) / 86400000;
      sc += Math.max(0, 3 - days);
    } else {
      sc += 2;
    }
    return sc;
  };
  return [...flat].sort((a, b) => score(b) - score(a))[0];
}

// Deterministic per-topic variant pick (stable across re-runs of the same
// topic, different across topics/days) — breaks the identical-line AI tell
// in fallback reel scripts without introducing run-to-run randomness.
function pickByTitle(title, arr) {
  let h = 0;
  const s = String(title || "");
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return arr[h % arr.length];
}

function normKey(s) {
  return String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

// Reel topics from the last two prior build days (all reels those days, from
// out/instagram-reels filenames), so neither of a 2-reel day repeats. Today's
// files are ignored (re-run case). Returns slug titles, newest day first.
function previousReelTitles(now = new Date()) {
  try {
    const dir = (config.instagramReel && config.instagramReel.postDir) || "out/instagram-reels";
    if (!fs.existsSync(dir)) return [];
    const files = fs.readdirSync(dir).filter((f) => f.endsWith(".mp4")).sort();
    const ymd = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10).replace(/-/g, "");
    const byDate = new Map();
    for (const f of files) {
      const d = f.slice(0, 8);
      if (!/^\d{8}$/.test(d) || d >= ymd) continue;
      if (!byDate.has(d)) byDate.set(d, []);
      byDate.get(d).push(f);
    }
    const dates = [...byDate.keys()].sort().slice(-2);
    return dates
      .flatMap((d) => byDate.get(d))
      .map((f) => f.replace(/^\d{8}-/, "").replace(/\.mp4$/, "").replace(/-/g, " ").trim());
  } catch {
    return [];
  }
}

// TikTok-style reel hook: lead with a bold stat when the story has one,
// otherwise a short keyword-rich punch. The full real headline rides as the
// second slide so the story is never filler copy. Stat tokens keep their unit
// ("$32 billion", not "$32").
// Bare years (2026) are NOT stats — a lone year as the on-screen hook reads
// as a typo in the first frame. Require money, a unit, a %, or a grouped/decimal number.
const REEL_STAT_RE = /(\$[\d][\d,]*(?:\.\d+)?(?:\s*(?:million|billion|trillion))?|\b\d[\d,]*(?:\.\d+)%|\b\d{1,3}(?:,\d{3,})+(?:\.\d+)?%?|\b\d+\s+(?:million|billion|trillion)\b)/i;

function makeReelHook(topic) {
  const raw = niceness(topic.title || topic);
  const m = REEL_STAT_RE.exec(`${topic.snippet || ""} ${raw}`);
  // WOW rule: the big text is always a real headline a scroller can parse in
  // <1s. A bare stat ("2026", "$32") as the cover frame kills the swipe-stop.
  const big = phraseCut(raw, 48);
  return { big, line: m && phraseCut(raw, 48).toLowerCase() !== m[0].trim().toLowerCase() ? m[0].trim() : null };
}

function buildReelDeck(topic) {
  const raw = niceness(topic.title || topic);
  const sentences = String(topic.snippet || raw)
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const longForm = sentences.length >= 3 ? sentences : null;
  const handle = (config.instagram && config.instagram.handle) || "@theitsupportguru";
  const hk = makeReelHook(topic);
  // Daily IT Fix: 3-5s hook (a punchy stat/question), 10-15s of the real story
  // as quick fix-framed facts, then a 5s save/share CTA. Short, punchy, useful.
  const bodyPoints = longForm
    ? longForm.map((s) => phraseCut(s, 80)).filter((s) => !isRetailPromo(s)).slice(0, 3) // phraseCut: word-boundary, no trailing \u2026 fragment for TTS
    : [
        `${pickByTitle(raw, ["Here is the short version:", "The short version:", "In short:"])} ${phraseCut(raw, 72)}.`,
        pickByTitle(raw + "why", ["Why it matters to you: this changes what your phone, laptop, or accounts do next.", "What this means for you: sooner or later it lands on a device you own.", "This one is worth two minutes if you own the device — most of us do."]),
        pickByTitle(raw + "takeaway", ["The takeaway: know the fix before it lands on your desk.", "Bottom line: know the fix before it lands on your desk.", "My take: know the fix before it lands on your desk."])
      ];
  const slides = [{ text: hk.big, kind: "hook" }];
  if (hk.line) slides.push({ text: hk.line, kind: "body" });
  bodyPoints.forEach((b) => slides.push({ text: b, kind: "body" }));
  slides.push({ text: `Send this to someone who needs this fix. Follow ${handle} — daily fixes, no jargon.`, kind: "cta" }); // sends/reach is a top-3 2026 reel signal; saves follow via Explore
  return {
    id: slug(raw),
    niche: topic.nicheId || "",
    href: topic.link || "",
    title: phraseCut(raw, 70),
    pillar: "DAILY IT FIX",
    slides
  };
}

function reelCaption(deck) {
  const ig = config.instagram || {};
  // Lead with the real headline (keyword-rich for search); never a bare stat.
  // Long headlines cut mid-clause dangle ("...new leak pits."): prefer the
  // complete first clause, else the hook slide (already phraseCut-clean).
  const slides = deck.slides || [];
  const hookSlide = (slides.find((s) => s.kind === "hook")?.text || "").trim();
  let hook = (deck.title || hookSlide || "")
    .replace(/[.!…]+$/u, "")
    .trim();
  if (hook.length > 54) {
    const comma = hook.indexOf(",");
    const head = comma > 0 ? hook.slice(0, comma).trim() : "";
    if (head.length >= 24) hook = head;
    // No comma: keep the full ≤70 phraseCut title (word-boundary clean, e.g.
    // "...super resolution to 615 million") — the 48-char hook slide can
    // dangle worse ("...video super."). Fall back to it only on a dangling
    // conjunction/preposition/article ending.
    else if (hookSlide && /\b(and|or|the|a|an|to|of|in|on|with|for)$/i.test(hook)) hook = hookSlide;
  }
  const base = (ig.baseHashtags || []).map((t) => t);
  const niche = (ig.nicheHashtags && ig.nicheHashtags[deck.niche]) || [];
  const tags = [...new Set([...base, ...niche]).values()].slice(0, ig.hashtagLimit || 15).join(" ");
  const signoff = pickByTitle(hook, ["daily fixes, no jargon", "one fix every weekday, no jargon", "real fixes, explained plainly"]);
  return `${hook}.\n\nSend this fix to someone who needs it.\n\n${ig.handle} — ${signoff}.\n\n${tags}`;
}

export function generateReel(opts = {}) {
  const data = loadTopics();
  const flat = Array.isArray(data)
    ? data.flatMap((g) => (g.items || []).map((it) => ({ ...it, nicheId: g.nicheId })))
    : [];
  const topic = pickReelTopic(flat, opts.excludeTitle ? [opts.excludeTitle] : []) || { title: "The new class of AI agents just got fast", nicheId: "ai" };
  const deck = buildReelDeck(topic);
  const d = new Date();
  const dayKey = new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10).replace(/-/g, "");
  const script = { date: dayKey, deck, caption: reelCaption(deck) };
  fs.mkdirSync("data", { recursive: true });
  fs.writeFileSync(path.join("data", opts.file || "reel.json"), JSON.stringify(script, null, 2));
  return script;
}

export default { generate, pickReelTopic, generateReel };