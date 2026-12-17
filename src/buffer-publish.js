import fs from "node:fs";
import path from "node:path";
import config from "../config.json" with { type: "json" };
import { spawnSync } from "node:child_process";
import { loadPlan, captionForPost } from "./ig-generator.js";

const API = "https://api.buffer.com";
const SCHED_STATE = path.join("data", "buffer-scheduled.json");
const CHANNEL_CACHE = path.join("data", "buffer-channels.json");
const TZ_OFFSET_MS = 10 * 3600 * 1000; // AEST (Australia/Brisbane, no DST)

function apiKey() {
  const raw = process.env.BUFFER_API_KEY || (config.buffer && config.buffer.apiKey) || "";
  const key = String(raw).trim();
  // A pasted masked-token copy ("••••...") fails fetch with a cryptic
  // ByteString error; diagnose it plainly (never print the key itself).
  const badIdx = [...key].findIndex((ch) => ch.charCodeAt(0) > 127);
  if (badIdx >= 0) {
    throw new Error(`BUFFER_API_KEY contains a non-ASCII character at index ${badIdx} (likely copied masked bullets) — re-copy the real token via Buffer's Copy button and update the secret`);
  }
  return key;
}

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

async function gql(query, retries = 3) {
  const key = apiKey();
  if (!key) throw new Error("No Buffer API key. Set BUFFER_API_KEY env or config.json -> buffer.apiKey");
  let lastErr = null;
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const res = await fetch(API, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + key },
        body: JSON.stringify({ query })
      });
      if (!res.ok && res.status >= 500) {
        if (attempt < retries) {
          const backoff = Math.min(2000 * Math.pow(2, attempt - 1), 15000);
          console.log(`[buffer] HTTP ${res.status} (attempt ${attempt}/${retries}), retrying in ${backoff}ms`);
          await sleep(backoff);
          continue;
        }
        throw new Error(`buffer api HTTP ${res.status} — Buffer may be down, retry the workflow`);
      }
      const data = await res.json().catch(() => ({}));
      if (data.errors && data.errors.length) {
        const msg = data.errors.map((e) => e.message).join("; ");
        if (/unauthorized|invalid.*token|expired/i.test(msg)) {
          throw new Error("buffer api UNAUTHORIZED: key invalid/expired. FIX: regenerate at publish.buffer.com/settings/api and update the BUFFER_API_KEY secret. Detail: " + msg);
        }
        if (/limitreached|quota|limit.*reached/i.test(msg)) {
          throw new Error("buffer api LIMIT: free tier hit (100 req/24h, 10 queued/channel). FIX: let the queue drain, then re-run. Detail: " + msg);
        }
        if (/scheduled time must be in the future/i.test(msg)) {
          throw new Error("buffer api PAST-DUE: " + msg + " (caller should have remapped to a future time)");
        }
        if (/rate limit|timeout|50[234]|network|temporar|econn|etimedout|socket/i.test(msg) && attempt < retries) {
          const backoff = Math.min(2000 * Math.pow(2, attempt - 1), 15000);
          console.log(`[buffer] retryable (${attempt}/${retries}) in ${backoff}ms: ${msg}`);
          await sleep(backoff);
          continue;
        }
        throw new Error("buffer api: " + msg);
      }
      return data.data;
    } catch (e) {
      lastErr = e;
      // Classified errors fail fast; network-level failures get retried.
      if (/UNAUTHORIZED|buffer api LIMIT|buffer api PAST-DUE|buffer api: |buffer api HTTP/.test(e.message)) throw e;
      if (attempt < retries) {
        const backoff = Math.min(2000 * Math.pow(2, attempt - 1), 15000);
        console.log(`[buffer] fetch fail (${attempt}/${retries}) in ${backoff}ms: ${e.message}`);
        await sleep(backoff);
        continue;
      }
      throw e;
    }
  }
  throw lastErr || new Error("buffer api: unknown failure after retries");
}

async function getOrganizations() {
  const data = await gql("{ account { id name organizations { id name } } }");
  return (data.account && data.account.organizations) || [];
}

async function getChannels(orgId) {
  const q = `query { channels(input: { organizationId: ${JSON.stringify(orgId)} }) { id name displayName service isQueuePaused } }`;
  const data = await gql(q);
  return (data && data.channels) || [];
}

async function resolveChannelId() {
  if (config.buffer && config.buffer.channelId) return config.buffer.channelId;
  if (fs.existsSync(CHANNEL_CACHE)) {
    try {
      const c = JSON.parse(fs.readFileSync(CHANNEL_CACHE, "utf8"));
      if (c && c.channelId) return c.channelId;
    } catch {}
  }
  const orgs = await getOrganizations();
  if (!orgs.length) throw new Error("No Buffer organizations found for this API key");
  const org = orgs[0];
  const channels = await getChannels(org.id);
  const ig = channels.filter((c) => /instagram/i.test(String(c.service || "")));
  if (!ig.length) {
    throw new Error("No Instagram channel in Buffer. Connect Instagram in Buffer first: " + JSON.stringify(channels.map((c) => ({ name: c.name, service: c.service })), null, 2));
  }
  const picked = ig[0];
  fs.mkdirSync("data", { recursive: true });
  fs.writeFileSync(CHANNEL_CACHE, JSON.stringify({ organizationId: org.id, channelId: picked.id, name: picked.displayName || picked.name }, null, 2));
  console.log(`[buffer] resolved channel ${picked.displayName || picked.name} (${picked.service}) -> ${picked.id}`);
  return picked.id;
}

const TIKTOK_CACHE = path.join("data", "buffer-tiktok.json");
async function resolveTikTokChannelId() {
  if (config.buffer && config.buffer.tiktokChannelId) return config.buffer.tiktokChannelId;
  if (fs.existsSync(TIKTOK_CACHE)) {
    try {
      const c = JSON.parse(fs.readFileSync(TIKTOK_CACHE, "utf8"));
      if (c && c.channelId) return c.channelId;
    } catch {}
  }
  const orgs = await getOrganizations();
  if (!orgs.length) throw new Error("No Buffer organizations found for this API key");
  const org = orgs[0];
  const channels = await getChannels(org.id);
  const tk = channels.filter((c) => /tiktok/i.test(String(c.service || "")));
  if (!tk.length) {
    throw new Error("No TikTok channel in Buffer. Connect TikTok in Buffer first: " + JSON.stringify(channels.map((c) => ({ name: c.name, service: c.service })), null, 2));
  }
  const picked = tk[0];
  fs.mkdirSync("data", { recursive: true });
  fs.writeFileSync(TIKTOK_CACHE, JSON.stringify({ organizationId: org.id, channelId: picked.id, name: picked.displayName || picked.name }, null, 2));
  console.log(`[buffer] resolved TikTok channel ${picked.displayName || picked.name} (${picked.service}) -> ${picked.id}`);
  return picked.id;
}

const X_CACHE = path.join("data", "buffer-x.json");
async function resolveXChannelId() {
  if (config.buffer && config.buffer.xChannelId) return config.buffer.xChannelId;
  if (fs.existsSync(X_CACHE)) {
    try {
      const c = JSON.parse(fs.readFileSync(X_CACHE, "utf8"));
      if (c && c.channelId) return c.channelId;
    } catch {}
  }
  const orgs = await getOrganizations();
  if (!orgs.length) throw new Error("No Buffer organizations found for this API key");
  const org = orgs[0];
  const channels = await getChannels(org.id);
  const x = channels.filter((c) => /twitter|x\b/i.test(String(c.service || "")));
  if (!x.length) {
    throw new Error("No X/Twitter channel in Buffer. Connect X in Buffer first: " + JSON.stringify(channels.map((c) => ({ name: c.name, service: c.service })), null, 2));
  }
  const picked = x[0];
  fs.mkdirSync("data", { recursive: true });
  fs.writeFileSync(X_CACHE, JSON.stringify({ organizationId: org.id, channelId: picked.id, name: picked.displayName || picked.name }, null, 2));
  console.log(`[buffer] resolved X channel ${picked.displayName || picked.name} (${picked.service}) -> ${picked.id}`);
  return picked.id;
}

function repoBase() {
  const rep = process.env.GITHUB_REPOSITORY || (config.buffer && config.buffer.repo);
  const ref = process.env.GITHUB_REF_NAME || (config.buffer && config.buffer.branch) || "main";
  if (!rep) throw new Error("No repo for media URLs. Set GITHUB_REPOSITORY or config.json -> buffer.repo");
  return `https://raw.githubusercontent.com/${rep}/${ref}`;
}

function postMediaUrls(post) {
  return (post.media || []).map((m) => `${repoBase()}/out/instagram-ready/${post.id}/${path.basename(m)}`);
}
function xMediaUrls(post) {
  return (post.media || []).slice(0,4).map((m) => `${repoBase()}/out/x-ready/${post.id}/${path.basename(m)}`);
}

function aestDate(d = new Date()) {
  return new Date(d.getTime() + TZ_OFFSET_MS).toISOString().slice(0, 10);
}

function toIso(dateStr, hm, jitterMin = 0) {
  const [y, m, dd] = dateStr.split("-");
  const [hh, mm] = String(hm).split(":").map(Number);
  const total = hh * 60 + mm + jitterMin;
  const jh = String(Math.floor(total / 60) % 24).padStart(2, "0");
  const jm = String((((total % 60) + 60) % 60)).padStart(2, "0");
  return new Date(`${y}-${m}-${dd}T${jh}:${jm}:00+10:00`).toISOString();
}

// Deterministic per-(date,slot) jitter ±10–25min. Publish timestamps are what
// Instagram sees — minute-exact daily repetition is a classic bot signal.
function jitterFor(dateStr, slot) {
  let h = 2166136261;
  const s = dateStr + ":jitter:" + slot;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const r = (h >>> 0) / 4294967296;
  return Math.round(10 + r * 15) * ((h & 1) ? 1 : -1);
}

function nextDayStr(dateStr) {
  const [y, m, dd] = dateStr.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, dd) + 86400000).toISOString().slice(0, 10);
}

function createPostMutation({ text, channelId, dueAt, imageUrls, videoUrl, postType = "post", platform = "instagram" }) {
  const assets = [];
  for (const u of imageUrls || []) assets.push(`{ image: { url: ${JSON.stringify(u)} } }`);
  if (videoUrl) assets.push(`{ video: { url: ${JSON.stringify(videoUrl)} } }`);
  const isX = platform === "x" || platform === "twitter";
  const meta = (platform === "tiktok" || isX) ? "" : `metadata: { instagram: { type: ${postType}, shouldShareToFeed: true } }`;
  const frags = `... on PostActionSuccess { post { id status } } ... on InvalidInputError { message } ... on RestProxyError { message } ... on LimitReachedError { message } ... on UnexpectedError { message } ... on UnauthorizedError { message } ... on NotFoundError { message }`;
  const metaFrag = meta ? `, ${meta}` : "";
  return `mutation { createPost(input: { text: ${JSON.stringify(text)}, channelId: ${JSON.stringify(channelId)}, schedulingType: automatic, mode: ${dueAt ? "customScheduled" : "addToQueue"}${dueAt ? `, dueAt: ${JSON.stringify(dueAt)}` : ""}, needsApproval: false${metaFrag}${assets.length ? `, assets: [${assets.join(",")}]` : ""} }) { ${frags} } }`;
}

// editPost replaces a whole scheduled post (text + assets + metadata + dueAt).
// The channel and approval state are untouched, so this is safe to run right up
// to publish time for a content/design refresh.
function editPostMutation({ id, text, dueAt, imageUrls, videoUrl, postType = "post", platform = "instagram" }) {
  const assets = [];
  for (const u of imageUrls || []) assets.push(`{ image: { url: ${JSON.stringify(u)} } }`);
  if (videoUrl) assets.push(`{ video: { url: ${JSON.stringify(videoUrl)} } }`);
  const isX = platform === "x" || platform === "twitter";
  const meta = (platform === "tiktok" || isX) ? "" : `metadata: { instagram: { type: ${postType}, shouldShareToFeed: true } }`;
  const frags = `... on PostActionSuccess { post { id status } } ... on InvalidInputError { message } ... on RestProxyError { message } ... on LimitReachedError { message } ... on UnexpectedError { message } ... on UnauthorizedError { message } ... on NotFoundError { message }`;
  const metaFrag = meta ? `, ${meta}` : "";
  return `mutation { editPost(input: { id: ${JSON.stringify(id)}, text: ${JSON.stringify(text)}, schedulingType: automatic, mode: customScheduled, dueAt: ${JSON.stringify(dueAt)}${metaFrag}${assets.length ? `, assets: [${assets.join(",")}]` : ""} }) { ${frags} } }`;
}

function loadState() {
  if (!fs.existsSync(SCHED_STATE)) return {};
  try {
    return JSON.parse(fs.readFileSync(SCHED_STATE, "utf8"));
  } catch {
    return {};
  }
}

// Concurrent-run guard (Dec 15 incident): two dispatches racing on the same
// day each checked out the pre-run state, both scheduled "their" regenerated
// plan, and the account sent 9 posts on Dec 11 (incl. a duplicate Mythbuster).
// Before scheduling, union-merge any slots another run already pushed to
// origin/main so dedup sees them. Best-effort, never blocks scheduling.
function mergeRemoteState() {
  if (!process.env.GITHUB_REPOSITORY) return;
  try {
    const fetchR = spawnSync("git", ["fetch", "origin", "main"], { encoding: "utf8", timeout: 60000 });
    if (fetchR.status !== 0) return;
    const show = spawnSync("git", ["show", "origin/main:" + SCHED_STATE.replace(/\\/g, "/")], { encoding: "utf8", timeout: 60000, maxBuffer: 8 * 1024 * 1024 });
    if (show.status !== 0 || !show.stdout) return;
    const remote = JSON.parse(show.stdout);
    const local = loadState();
    let changed = false;
    for (const [d, slots] of Object.entries(remote || {})) {
      for (const [k, v] of Object.entries(slots || {})) {
        if (v && typeof v === "object" && v.bufferId) {
          local[d] = local[d] || {};
          if (!local[d][k]) { local[d][k] = v; changed = true; }
        }
      }
    }
    if (changed) {
      saveState(local);
      console.log("[buffer] merged remote schedule state (concurrent-run guard)");
    }
  } catch (e) {
    console.warn(`[buffer] remote state merge skipped (non-fatal): ${e.message}`);
  }
}

function saveState(state) {
  fs.mkdirSync("data", { recursive: true });
  fs.writeFileSync(SCHED_STATE, JSON.stringify(state, null, 2));
}

// Headless persistence: the workflows commit data/ BEFORE Buffer scheduling
// runs, so a saved schedule-state would otherwise be lost between runs and
// every run would re-schedule the same slots (duplicates in Buffer). Push the
// state straight from here on GITHUB_TOKEN — best-effort, never fatal.
export async function pushState() {
  if (process.argv.some((a) => /--no-state-push/.test(a))) return false;
  if (!process.env.GITHUB_RUN_ID && !process.env.GITHUB_REPOSITORY) return false;
  try {
    const G = "git";
    const run = (args, opts = {}) => {
      const r = spawnSync(G, args, { stdio: ["ignore", "pipe", "pipe"], timeout: 120000, encoding: "utf8", ...opts });
      if (r.error || (r.status !== 0 && !opts.allowFail)) {
        throw new Error(`git ${args.join(" ")} failed: ${String((r.stderr || r.error?.message || "")).split("\n").slice(0,3).join(" ")}`);
      }
      return r;
    };
    // checkout@v5 persists the default GITHUB_TOKEN in git credentials, so
    // plain origin pushes work inside Actions; explicit URL as fallback.
    const remote = process.env.GITHUB_TOKEN && process.env.GITHUB_REPOSITORY
      ? `https://x-access-token:${process.env.GITHUB_TOKEN}@github.com/${process.env.GITHUB_REPOSITORY}.git`
      : "origin";
    run(["add", SCHED_STATE, "data/performance.json", "data/niche-weights.json"]);
    if (run(["diff", "--cached", "--quiet"], { allowFail: true }).status === 0) return false; // nothing new
    run(["-c", "user.name=ig-auto-bot", "-c", "user.email=ig-auto-bot@users.noreply.github.com",
         "commit", "-m", `buffer: update schedule state ${new Date().toISOString().slice(0, 16)}`]);
    run(["pull", "--rebase", "--autostash"]).toString();
    run(["push", remote, "HEAD:main"]);
    console.log("[buffer] schedule state pushed to repo (dedup-safe next run)");
    return true;
  } catch (e) {
    console.warn(`[buffer] state push skipped (non-fatal): ${String(e.message).split("\n")[0]}`);
    return false;
  }
}

export async function scheduleDate(dateStr, { dry = false, reel = false, force = false } = {}) {
  // Dec 2026 rework: CONSISTENT daily execution. Random 50% skip-days made the
  // account look dead for 2-3 day stretches (algo + audience both punish gaps).
  // Stealth every-other-day remains available via config
  // instagram.stealthEveryOtherDay=true, but off by default.
  if (!dry && !force && config.instagram && config.instagram.stealthEveryOtherDay === true) {
    const n = parseInt(dateStr.replace(/-/g, ""), 10);
    let hash = (n * 2654435761) % 100;
    if (hash < 0) hash += 100;
    if (hash >= 50) {
      console.log(`[buffer] Skipped - every-2-days random cycle (hash ${hash}/100, date ${dateStr})`);
      return { date: dateStr, scheduled: [], skipped: true };
    }
  }
  const plan = loadPlan();
  if (!plan || plan.date !== dateStr) throw new Error(`No plan for ${dateStr} (have ${plan ? plan.date : "none"})`);
  const manifestPath = path.join(config.instagram.postDir, "manifest.json");
  if (!fs.existsSync(manifestPath)) throw new Error("No manifest.json — run ig-render first");
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  if (manifest.date !== dateStr) throw new Error(`Manifest date ${manifest.date} != ${dateStr}`);

  const times = config.instagram.postingTimes || ["06:30", "10:00", "13:00"];
  const gfCfg = (config.instagram && config.instagram.fridayGadgetFocus) || {};
  mergeRemoteState();
  const state = loadState();
  const scheduled = [];

  // Dec 2026 cadence: 2 cards/day on a rotating pillar pair (RedFlag+Guide on
  // even dates, Myth+Secrets on odd) + the daily reel. Every pillar still
  // appears every 2 days; posting days are predictable for the algorithm.
  // instagram.dailyCardTarget (default 2) sets the card count.
  const cardTarget = (config.instagram && config.instagram.dailyCardTarget) || 2;
  const dayNum = parseInt(dateStr.replace(/-/g, ""), 10);
  const rotateSlots = dayNum % 2 === 0 ? [0, 3] : [1, 2];
  const bySlot = new Map(manifest.posts.map((p) => [p.slot, p]));
  const chosen = rotateSlots.map((s2) => bySlot.get(s2)).filter(Boolean);
  for (const p of manifest.posts) {
    if (chosen.length >= cardTarget) break;
    if (!chosen.includes(p)) chosen.push(p);
  }
  const gfPost = manifest.posts.find((p) => p.kind === "gadget-focus");
  if (gfPost && !chosen.includes(gfPost)) chosen.push(gfPost);
  const shuffled = chosen;
  const targetCount = chosen.length;
  // Shuffle posting times same date seed so each RUN gets random day/times combo
  const shuffledTimes = [...times].sort((a,b)=>{
    let ha=19; for(const ch of (a+dateStr)) ha=(ha*37+ch.charCodeAt(0))%1000;
    let hb=19; for(const ch of (b+dateStr)) hb=(hb*37+ch.charCodeAt(0))%1000;
    return ha-hb;
  });
  if (!dry) console.log(`[buffer] selected ${shuffled.length}/${manifest.posts.length} posts for ${dateStr} (target ${targetCount}) times ${shuffledTimes.slice(0,shuffled.length).join(",")}`);

  const failures = [];
  // Buffer hard-rejects dueAt <= now. The build takes ~2h, so early slots may
  // already be past by schedule time. Keep 15min headroom for API latency.
  const FUTURE_SKEW_MS = 15 * 60 * 1000;
  const nowMs = Date.now();
  const isFuture = (iso) => new Date(iso).getTime() > nowMs + FUTURE_SKEW_MS;
  const orderedTimes = [...times].sort();

  let timeIdx=0;
  for (const post of shuffled) {
    const gfTime = post.kind === "gadget-focus" ? gfCfg.time : null;
    const base = gfTime || shuffledTimes[timeIdx % shuffledTimes.length] || times[post.slot] || times[0];
    timeIdx++;
    if (state[dateStr] && state[dateStr][post.slot]) {
      console.log(`[buffer] already scheduled slot ${post.slot} for ${dateStr} (buffer ${state[dateStr][post.slot].bufferId})`);
      continue;
    }
    // Future-guard: remap past times to the next future time today, else same
    // time tomorrow. Never send a past dueAt to Buffer.
    let due = toIso(dateStr, base, jitterFor(dateStr, post.slot));
    if (!dry && !isFuture(due)) {
      const later = orderedTimes.map((t) => toIso(dateStr, t, jitterFor(dateStr, post.slot))).find(isFuture);
      due = later || toIso(nextDayStr(dateStr), base, jitterFor(dateStr, post.slot));
      console.log(`[buffer] slot ${post.slot} base time ${base} already past — moved to ${due}`);
    }
    const urls = postMediaUrls(post);
    if (!urls.length) {
      const msg = `slot ${post.slot} ("${post.title}") has 0 media. FIX: re-run ig-render, check out/instagram-ready/${post.id}/ for PNGs`;
      console.log(`[buffer] skipping — ${msg}`);
      failures.push({ slot: post.slot, title: post.title, error: msg });
      continue;
    }
    const text = captionForPost(post);
    if (text.length > 2200) {
      const msg = `slot ${post.slot} caption ${text.length} chars > IG 2200 limit. FIX: shorten captionFor() output`;
      console.log(`[buffer] skipping — ${msg}`);
      failures.push({ slot: post.slot, title: post.title, error: msg });
      continue;
    }
    const channelId = dry ? (config.buffer && config.buffer.channelId) || "CHANNEL_ID" : await resolveChannelId();
    const mutation = createPostMutation({ text, channelId, dueAt: due, imageUrls: urls });

    if (dry) {
      scheduled.push({ slot: post.slot, title: post.title, due, urls, text: text.slice(0, 80) + "…" });
      console.log(`[buffer] (dry) slot ${post.slot} "${post.title}" @ ${due} (${urls.length} imgs, ${text.length} chars)`);
      continue;
    }

    // Per-slot recovery: one rejection must not abort the remaining slots,
    // and state is saved incrementally so partial progress survives.
    try {
      const data = await gql(mutation);
      const res = data.createPost || {};
      const pid = res.post && res.post.id;
      if (!pid) throw new Error(res.message || "no post id in response");
      state[dateStr] = state[dateStr] || {};
      state[dateStr][post.slot] = { postId: post.id, bufferId: pid, dueAt: due, niche: post.niche || "", title: post.title };
      saveState(state);
      console.log(`[buffer] scheduled slot ${post.slot} "${post.title}" -> ${pid} @ ${due}`);
      scheduled.push({ slot: post.slot, title: post.title, bufferId: pid, dueAt: due });
    } catch (e) {
      console.log(`[buffer] slot ${post.slot} ("${post.title}") failed, continuing with next slot: ${e.message}`);
      failures.push({ slot: post.slot, title: post.title, error: e.message });
    }
    await sleep(1500);
  }

  if (reel) {
    const r = await scheduleReel(dateStr, { dry, state });
    scheduled.push(...(r.scheduled || []));
  }

  if (!dry) saveState(state);
  // Restore the analytics loop headlessly. Monitoring previously ran only in
  // daily.yml AFTER steps that fail for unrelated reasons, so
  // data/performance.json froze in Aug 2026 and niche weights drifted on dead
  // data. Monitor + reweight in this same run; never block posting on it.
  if (!dry) {
    try {
      const boost = await import("./boost-agent.js");
      await boost.monitor();
      await boost.reweight();
    } catch (e) {
      console.warn(`[buffer] boost monitor skipped (non-fatal): ${e.message}`);
    }
  }
  if (!dry) await pushState();
  if (failures.length && !scheduled.length) {
    throw new Error(`Buffer scheduling failed for all ${failures.length} slot(s): ${failures.map((f) => `[${f.slot}] ${f.error}`).join("; ")}`);
  }
  if (failures.length) {
    console.log(`[buffer] done with ${failures.length} failure(s), ${scheduled.length} scheduled — state saved, re-run is safe (no duplicates)`);
  }
  return { date: dateStr, scheduled, failures };
}

export async function scheduleReel(dateStr, { dry = false, state: priorState } = {}) {
  const reelDir = (config.instagramReel && config.instagramReel.postDir) || "out/instagram-reels";
  if (!fs.existsSync(reelDir)) {
    console.log("[buffer] no reel dir, skipping reel");
    return { scheduled: [] };
  }
  const ymd = dateStr.replace(/-/g, "");
  const all = fs.readdirSync(reelDir).filter((f) => f.startsWith(ymd + "-") && f.endsWith(".mp4")).sort();
  if (!all.length) {
    console.log(`[buffer] no reel for ${dateStr}, skipping reel`);
    return { scheduled: [] };
  }
  // Dec 2026: up to TWO daily reels (discovery surface). Slot 1 = postingTime,
  // slot 2 = secondPostingTime, each with its own dedup state key. Kill-switch:
  // instagramReel.secondDaily=false schedules only the first.
  const cfg = config.instagramReel || {};
  const maxReels = cfg.secondDaily === false ? 1 : 2;
  const files = all.slice(0, maxReels);
  const slotTimes = [cfg.postingTime || "14:00", cfg.secondPostingTime || "20:30"];
  const slotKeys = ["reel", "reel2"];
  const state = priorState || loadState();
  const scheduled = [];
  let channelId = null;

  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    const key = slotKeys[i];
    if (state[dateStr] && state[dateStr][key]) {
      console.log(`[buffer] already scheduled ${key} for ${dateStr} (buffer ${state[dateStr][key].bufferId})`);
      continue;
    }
    const capFile = path.join(reelDir, file.replace(/\.mp4$/, ".txt"));
    const text = fs.existsSync(capFile) ? fs.readFileSync(capFile, "utf8").trim() : "";
    let due = toIso(dateStr, slotTimes[i] || slotTimes[0]);
    // Future-guard: a late re-run must never send a past dueAt (Buffer rejects).
    if (!dry && new Date(due).getTime() <= Date.now() + 15 * 60 * 1000) {
      due = toIso(nextDayStr(dateStr), slotTimes[i] || slotTimes[0]);
    }
    const videoUrl = `${repoBase()}/out/instagram-reels/${file}`;
    if (dry) {
      console.log(`[buffer] (dry) ${key} "${file}" @ ${due} (video ${videoUrl})`);
      scheduled.push({ reel: file, due, videoUrl });
      continue;
    }
    if (!channelId) channelId = await resolveChannelId();
    try {
      const mutation = createPostMutation({ text, channelId, dueAt: due, videoUrl, postType: "reel" });
      const data = await gql(mutation);
      const res = (data && data.createPost) || {};
      const pid = res.post && res.post.id;
      if (!pid) throw new Error(res.message || "no post id in response");
      state[dateStr] = state[dateStr] || {};
      state[dateStr][key] = { file, bufferId: pid, dueAt: due, niche: reelNiche(dateStr, key === "reel2" ? "reel2.json" : "reel.json") };
      console.log(`[buffer] scheduled ${key} "${file}" -> ${pid} @ ${due}`);
      scheduled.push({ reel: file, bufferId: pid, due });
    } catch (e) {
      // Per-reel recovery: one rejection never blocks the other reel/cards.
      console.warn(`[buffer] ${key} "${file}" failed (continuing): ${e.message}`);
    }
    await sleep(1500);
  }
  return { scheduled };
}

// ---- TikTok headless cloud publishing (Buffer is primary, same as IG) ----
function tiktokVideoUrl(file) {
  return `${repoBase()}/out/tiktok-ready/${file}`;
}

function hashTikTok(s) { let h=2166136261; for(let i=0;i<s.length;i++){h^=s.charCodeAt(i); h=Math.imul(h,16777619);} return h>>>0; }
function rndTikTok(seed){ let t=seed>>>0; return function(){ t+=0x6d2b79f5; let r=Math.imul(t^(t>>>15),1|t); r^=r+Math.imul(r^(r>>>7),61|r); return ((r^(r>>>14))>>>0)/4294967296; } }
function randomizedTikTokTimes(dateStr, count){
  // Deterministic per date, 08:00-22:00, randomized minutes, min 75m gap — looks human, not bot-fixed.
  const rnd = rndTikTok(hashTikTok(dateStr));
  const mins=[];
  for(let i=0;i<count;i++){
    let t, attempts=0;
    do{ t=480+Math.floor(rnd()*840); attempts++; if(attempts>80) break; } while(mins.some(m=>Math.abs(m-t)<75));
    mins.push(t);
  }
  mins.sort((a,b)=>a-b);
  return mins.map(m=>`${String(Math.floor(m/60)).padStart(2,"0")}:${String(m%60).padStart(2,"0")}`);
}
export async function scheduleTikTok(dateStr, { dry = false, state: priorState } = {}) {
  const tiktokDir = (config.tiktok && config.tiktok.postDir) || (config.tiktokBot && config.tiktokBot.postDir) || "out/tiktok-ready";
  const scriptsPath = path.join("data", "scripts.json");
  if (!fs.existsSync(scriptsPath)) {
    console.log("[buffer:tiktok] no scripts.json — run scheduler generate first, skipping TikTok");
    return { scheduled: [] };
  }
  const decks = JSON.parse(fs.readFileSync(scriptsPath, "utf8"));
  if (!Array.isArray(decks) || !decks.length) {
    console.log("[buffer:tiktok] no decks, skipping");
    return { scheduled: [] };
  }
  // Only schedule videos that actually exist on disk (render step may have failed for some)
  let available = decks.filter((d) => fs.existsSync(path.join(tiktokDir, d.id + ".mp4")));
  if (!available.length) {
    // Fallback: scripts.json stale (e.g. after curate reset) — pick whatever mp4s exist
    try {
      const files = fs.readdirSync(tiktokDir).filter((f) => f.endsWith(".mp4"));
      if (files.length) {
        console.log(`[buffer:tiktok] scripts.json mismatch — falling back to ${files.length} existing mp4(s)`);
        available = files.map((f) => {
          const id = f.replace(/\.mp4$/, "");
          const deck = decks.find((d) => d.id === id);
          const capFile = path.join(tiktokDir, f.replace(/\.mp4$/, ".txt"));
          const title = deck ? deck.title : id.replace(/-/g, " ");
          const niche = deck ? deck.niche : "ai";
          return { id, title, niche, _capFile: capFile };
        });
      }
    } catch {}
  }
  if (!available.length) {
    console.log(`[buffer:tiktok] no rendered mp4s in ${tiktokDir}, skipping`);
    return { scheduled: [] };
  }
  const state = priorState || loadState();
  const scheduled = [];
  // Deterministic shuffle per date so same day always picks same 3 but varies across days
  const shuffled = [...available].sort((a, b) => {
    let ha = 23; for (const ch of (a.id + dateStr)) ha = (ha * 31 + ch.charCodeAt(0)) % 1000;
    let hb = 23; for (const ch of (b.id + dateStr)) hb = (hb * 31 + ch.charCodeAt(0)) % 1000;
    return ha - hb;
  }).slice(0, Math.min((config.tiktok && config.tiktok.maxPerDay) || 3, available.length));

  const times = randomizedTikTokTimes(dateStr, shuffled.length);
  let idx = 0;
  for (const deck of shuffled) {
    const capFile = path.join(tiktokDir, deck.id + ".txt");
    const text = fs.existsSync(capFile) ? fs.readFileSync(capFile, "utf8").trim() : `${deck.title}\n\n${(config.tiktok && config.tiktok.cta) || ""}`;
    const due = toIso(dateStr, times[idx]);
    const key = `tiktok${idx}`;
    if (state[dateStr] && state[dateStr][key]) {
      console.log(`[buffer:tiktok] already scheduled ${key} for ${dateStr} (buffer ${state[dateStr][key].bufferId})`);
      idx++;
      continue;
    }
    const videoUrl = tiktokVideoUrl(deck.id + ".mp4");
    const channelId = dry ? (config.buffer && config.buffer.tiktokChannelId) || (config.buffer && config.buffer.channelId) || "CHANNEL_ID" : await resolveTikTokChannelId();
    const mutation = createPostMutation({ text, channelId, dueAt: due, videoUrl, platform: "tiktok" });
    if (dry) {
      console.log(`[buffer:tiktok] (dry) ${deck.id} @ ${due} (video ${videoUrl})`);
      scheduled.push({ tiktok: deck.id, due, videoUrl, text: text.slice(0, 80) + "…" });
      idx++;
      continue;
    }
    const data = await gql(mutation);
    const res = data.createPost || {};
    const pid = res.post && res.post.id;
    if (!pid) throw new Error(`Buffer rejected TikTok ${deck.id}: ${res.message || "no post id"}`);
    state[dateStr] = state[dateStr] || {};
    state[dateStr][key] = { deckId: deck.id, bufferId: pid, dueAt: due, niche: deck.niche || "", title: deck.title };
    console.log(`[buffer:tiktok] scheduled ${deck.id} -> ${pid} @ ${due}`);
    scheduled.push({ tiktok: deck.id, bufferId: pid, due });
    idx++;
  }
  if (!dry && priorState) { /* caller saves */ } else if (!dry) saveState(state);
  return { scheduled, state };
}

export async function scheduleX(dateStr, { dry = false, state: priorState } = {}) {
  const xDir = (config.x && config.x.postDir) || "out/x-ready";
  const manifestPath = path.join(xDir, "manifest.json");
  if (!fs.existsSync(manifestPath)) {
    console.log("[buffer:x] no manifest at "+manifestPath+" — run x-render first, skipping X");
    return { scheduled: [] };
  }
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  if (manifest.date !== dateStr) throw new Error(`X manifest date ${manifest.date} != ${dateStr}`);
  // stealth gating — independent X hash so IG and X don't always skip same day — 50% every 2 days
  if (!dry) {
    const n = parseInt(dateStr.replace(/-/g,""),10) ^ 0x9e3779b9;
    let hash = (n * 2654435761) % 100;
    if (hash < 0) hash += 100;
    if (hash >= 50) {
      console.log(`[buffer:x] Skipped - every-2-days cycle (hash ${hash}/100, date ${dateStr})`);
      return { date: dateStr, scheduled: [], skipped: true };
    }
  }
  const times = (config.x && config.x.postingTimes) || ["06:00","12:00","17:00","20:00"];
  const state = priorState || loadState();
  const scheduled=[];
  // Use same stealth "2-4 posts" logic but seeded for X (xor)
  const n2 = parseInt(dateStr.replace(/-/g,""),10) ^ 0x85ebca6b;
  let hash2 = (n2 * 1664525) % 3;
  if (hash2<0) hash2+=3;
  const targetCount = 2 + hash2;
  const shuffled=[...manifest.posts].sort((a,b)=>{
    let ha=31; for(const ch of (a.id+dateStr+"x")) ha=(ha*31+ch.charCodeAt(0))%1000;
    let hb=31; for(const ch of (b.id+dateStr+"x")) hb=(hb*31+ch.charCodeAt(0))%1000;
    return ha-hb;
  }).slice(0, Math.min(targetCount, manifest.posts.length));
  const shuffledTimes=[...times].sort((a,b)=>{
    let ha=19; for(const ch of (a+dateStr+"x")) ha=(ha*37+ch.charCodeAt(0))%1000;
    let hb=19; for(const ch of (b+dateStr+"x")) hb=(hb*37+ch.charCodeAt(0))%1000;
    return ha-hb;
  });
  if(!dry) console.log(`[buffer:x] stealth: selected ${shuffled.length}/${manifest.posts.length} X posts for ${dateStr} times ${shuffledTimes.slice(0,shuffled.length).join(",")}`);
  let timeIdx=0;
  for(const post of shuffled){
    const due=toIso(dateStr, shuffledTimes[timeIdx % shuffledTimes.length] || times[post.slot] || times[0]);
    timeIdx++;
    // X state key namespaced to avoid colliding with IG slot keys
    const xKey=`x${post.slot}`;
    if(state[dateStr] && state[dateStr][xKey]){
      console.log(`[buffer:x] already scheduled ${xKey} for ${dateStr} (buffer ${state[dateStr][xKey].bufferId})`);
      continue;
    }
    const urls=xMediaUrls(post);
    // X captions already 280-char via x-generator; fallback to post.caption
    let text=post.caption||"";
    // Ensure link is present if available and caption didn't already contain it
    if(post.link && !text.includes(post.link)) text = (text.trim()+" "+post.link).trim();
    const channelId=dry ? (config.buffer&&config.buffer.xChannelId) || (config.buffer&&config.buffer.channelId) || "CHANNEL_ID" : await resolveXChannelId();
    const mutation=createPostMutation({ text, channelId, dueAt: due, imageUrls: urls, platform:"x" });
    if(dry){
      scheduled.push({ slot: post.slot, title: post.title, due, urls, text: text.slice(0,80)+"…", chars: text.length });
      console.log(`[buffer:x] (dry) slot ${post.slot} "${post.title}" @ ${due} (${text.length} chars, ${urls.length} imgs)`);
      continue;
    }
    const data=await gql(mutation);
    const res=data.createPost||{};
    const pid=res.post&&res.post.id;
    if(!pid) throw new Error(`Buffer rejected X slot ${post.slot} ("${post.title}"): ${res.message||"no post id"}`);
    state[dateStr]=state[dateStr]||{};
    state[dateStr][xKey]={ postId: post.id, bufferId: pid, dueAt: due, niche: post.niche||"", title: post.title, platform:"x" };
    console.log(`[buffer:x] scheduled slot ${post.slot} "${post.title}" -> ${pid} @ ${due}`);
    scheduled.push({ slot: post.slot, title: post.title, bufferId: pid, dueAt: due });
  }
  if(!dry && !priorState) saveState(state);
  return { date: dateStr, scheduled, state };
}

// Reel niche comes from the reel script's deck (data/reel.json) so the boost
// agent can attribute reel performance to a niche for rotation weighting.
function reelNiche(dateStr, scriptFile = "reel.json") {
  try {
    const ymd = dateStr.replace(/-/g, "");
    if (fs.existsSync(path.join("data", scriptFile))) {
      const r = JSON.parse(fs.readFileSync(path.join("data", scriptFile), "utf8"));
      if (r && r.date && String(r.date).replace(/-/g, "") === ymd && r.deck && r.deck.niche) return r.deck.niche;
    }
  } catch {}
  return "";
}

// Refresh one or more already-scheduled Buffer posts with the current plan's
// text + media (editPost replaces the whole post; dueAt is preserved).
export async function updateSlots(dateStr, { dry = false, slots = [] } = {}) {
  const plan = loadPlan();
  if (!plan || plan.date !== dateStr) throw new Error(`No plan for ${dateStr} (have ${plan ? plan.date : "none"})`);
  const manifestPath = path.join(config.instagram.postDir, "manifest.json");
  if (!fs.existsSync(manifestPath)) throw new Error("No manifest.json — run ig-render first");
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  if (manifest.date !== dateStr) throw new Error(`Manifest date ${manifest.date} != ${dateStr}`);
  const state = loadState();
  const day = state[dateStr] || {};
  const targets = slots.length
    ? slots
    : Object.keys(day).filter((k) => /^\d+$/.test(k)).map(Number).sort((a, b) => a - b);
  const updated = [];
  for (const slot of targets) {
    const rec = day[slot];
    if (!rec || !rec.bufferId || String(rec.bufferId).startsWith("web-")) {
      console.log(`[buffer] slot ${slot}: ${rec ? "not a Buffer post (" + rec.bufferId + ")" : "not scheduled"} — skipping`);
      continue;
    }
    const post = manifest.posts.find((p) => p.slot === slot);
    if (!post) {
      console.log(`[buffer] slot ${slot}: no post in manifest — skipping`);
      continue;
    }
    const text = captionForPost(post);
    const urls = postMediaUrls(post);
    const mutation = editPostMutation({ id: rec.bufferId, text, dueAt: rec.dueAt, imageUrls: urls });
    if (dry) {
      console.log(`[buffer] (dry) slot ${slot} "${post.title}" -> ${rec.bufferId} @ ${rec.dueAt} (${urls.length} assets, caption ${text.length} chars)`);
      console.log(`        caption: ${text.slice(0, 90).replace(/\n/g, " ")}…`);
      console.log(`        asset 0: ${urls[0] || "(none)"}`);
      updated.push({ slot, bufferId: rec.bufferId, text: text.slice(0, 80) + "…", urls });
      continue;
    }
    const data = await gql(mutation);
    const res = data.editPost || {};
    if (res.post && res.post.id) {
      console.log(`[buffer] updated slot ${slot} "${post.title}" -> ${res.post.id} (status ${res.post.status}) @ ${rec.dueAt}`);
      updated.push({ slot, bufferId: rec.bufferId, status: res.post.status });
    } else {
      throw new Error(`Buffer editPost failed for slot ${slot} (${rec.bufferId}): ${res.message || "no post id in response"}`);
    }
  }
  return { date: dateStr, updated };
}

export async function cmdStatus() {
  const orgs = await getOrganizations();
  console.log("Organizations:");
  for (const o of orgs) {
    const chans = await getChannels(o.id);
    console.log(`  ${o.name} (${o.id})`);
    for (const c of chans) {
      console.log(`    - ${c.displayName || c.name} [${c.service}] id=${c.id} paused=${c.isQueuePaused}`);
    }
  }
}

// Delete a scheduled Buffer post by its post id (used to pull duplicate posts
// when publishing moves between systems).
export async function deletePost(postId, { dry = false } = {}) {
  if (!postId) throw new Error("deletePost requires a Buffer post id");
  if (dry) {
    console.log(`[buffer] (dry) would delete post ${postId}`);
    return { id: postId, dry: true };
  }
  const mutation = `mutation { deletePost(input: { id: ${JSON.stringify(postId)} }) { ... on DeletePostSuccess { id } ... on VoidMutationError { message } } }`;
  const data = await gql(mutation);
  const res = data.deletePost || {};
  if (!res.id) throw new Error(`Buffer deletePost failed for ${postId}: ${res.message || "no id in response"}`);
  console.log(`[buffer] deleted post ${postId}`);
  return { id: res.id };
}

export default { scheduleDate, scheduleReel, scheduleTikTok, scheduleX, updateSlots, cmdStatus, deletePost };
export { gql, repoBase, resolveChannelId, resolveTikTokChannelId, resolveXChannelId, createPostMutation, loadState, saveState, aestDate, toIso, deletePost as deletePostNamed, scheduleTikTok as scheduleTikTokNamed, scheduleX as scheduleXNamed };

// Direct run: `node src/buffer-publish.js status | channels | schedule [--date=YYYYMMDD] [--dry] [--reel] [--tiktok] [--x] | update [--date=YYYYMMDD] [--slots=1,2] [--dry] | tiktok [--date=YYYY-MM-DD] [--dry] | x [--date=YYYY-MM-DD] [--dry]`
if (process.argv[1] && process.argv[1].replace(/\\/g, "/").endsWith("src/buffer-publish.js")) {
  const args = process.argv.slice(2);
  const cmd = args[0] || "help";
  const flag = (name) => {
    const a = args.find((x) => x.startsWith(`--${name}`));
    return a ? a.split("=").slice(1).join("=") : "";
  };
  const has = (name) => args.includes(`--${name}`);

  const run = async () => {
    if (cmd === "status") {
      await cmdStatus();
    } else if (cmd === "channels") {
      const orgs = await getOrganizations();
      for (const o of orgs) {
        const chans = await getChannels(o.id);
        for (const c of chans) console.log(`${c.id}\t${c.service}\t${c.displayName || c.name}`);
      }
    } else if (cmd === "schedule") {
      const date = (flag("date") || aestDate()).replace(/(\d{4})(\d{2})(\d{2})/, "$1-$2-$3");
      const r = await scheduleDate(date, { dry: has("dry"), reel: has("reel") });
      if (has("tiktok")) {
        const state = loadState();
        await scheduleTikTok(date, { dry: has("dry"), state });
        if (!has("dry")) saveState(state);
      }
      if (has("x")) {
        const state = loadState();
        await scheduleX(date, { dry: has("dry"), state });
        if (!has("dry")) saveState(state);
      }
    } else if (cmd === "tiktok") {
      const date = (flag("date") || aestDate()).replace(/(\d{4})(\d{2})(\d{2})/, "$1-$2-$3");
      await scheduleTikTok(date, { dry: has("dry") });
    } else if (cmd === "x") {
      const date = (flag("date") || aestDate()).replace(/(\d{4})(\d{2})(\d{2})/, "$1-$2-$3");
      await scheduleX(date, { dry: has("dry") });
    } else if (cmd === "update") {
      const date = (flag("date") || aestDate()).replace(/(\d{4})(\d{2})(\d{2})/, "$1-$2-$3");
      const slots = (flag("slots") || "").split(",").map((s) => parseInt(s, 10)).filter((n) => !isNaN(n));
      await updateSlots(date, { dry: has("dry"), slots });
    } else if (cmd === "delete") {
      const id = flag("id");
      if (!id) throw new Error("delete requires --id=<buffer post id>");
      await deletePost(id, { dry: has("dry") });
    } else {
      console.log("Usage: node src/buffer-publish.js status | channels | schedule [--date=YYYY-MM-DD] [--dry] [--reel] [--tiktok] [--x] | tiktok [--date=YYYY-MM-DD] [--dry] | x [--date=YYYY-MM-DD] [--dry] | update [--date=YYYY-MM-DD] [--slots=1,2] [--dry] | delete --id=<post id> [--dry]");
    }
  };

  run()
    .then(async () => {
      await new Promise((r) => setTimeout(r, 150));
      process.exit(0);
    })
    .catch((e) => {
      console.error("[buffer] " + e.message);
      setTimeout(() => process.exit(1), 150);
    });
}