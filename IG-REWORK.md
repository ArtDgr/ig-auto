# IG Rework — @theitsupportguru (Dec 2026)

Shared brief for the two-agent rework. **Ember** (this repo session) owns the
pipeline changes below. **Muse** picks up the open list in §7 — no file
overlap unless noted. Supersedes `growth-strategy.md` where they conflict
(that doc's 5-posts/day + 8–10 hashtag advice is retired: it predates the
5-tag cap and the account's actual safe cadence).

---

## 1. Audit findings (evidence, Dec 11)

| # | Finding | Evidence |
|---|---|---|
| 1 | **Everything-bagel positioning.** 7 niches (AI, gadgets, Apple, hardware, security, IT support, cloud) = about nothing. Handle promises a guru; feed delivers rewritten tech news. | `config.json` niches; Dec 10 reel = App Store rankings news |
| 2 | **Blind analytics.** `data/performance.json` froze 2026-08-25 (56 posts, ~all zeros). Boost monitoring ran only in `daily.yml` after unrelated failing steps, so niche reweighting (hardware 3.0×, apple 1.98×) drifted on dead data for 3+ months. | performance.json ranges; niche-weights.json |
| 3 | **Dead-account cadence.** Knuth 50% skip + random 2–4 slice → posting gaps of 2–3 days, unpredictable times. Algo + audience both punish gaps. | `buffer-scheduled.json` dates: Nov 10, 12, 17, 18, 20, 25, 27, 28… |
| 4 | **Weak covers.** Rainbow topic-accent borders (red/green/purple grid = no brand recognition), giant translucent motif SVGs centred over photo+text, headlines floating mid-frame. | Dec 10 PNGs (`you-charge-overnight…`, `the-upgrade…`, `build-a-simple…`) |
| 5 | **Bare-stat reel hooks.** `makeReelHook` promoted the first number in the story to the cover frame — Dec 10 reel's first frame is literally **"2026"**. Fallback scripts were filler ("bleeding-edge tech"). | `data/reel.json`; `src/generator.js` |
| 6 | **Same-day topic cannibalisation.** Dec 10 shipped "charge overnight to 100%" (slot 0) **and** "must charge iPhone to 100%" (slot 1). | Dec 10 manifest |
| 7 | **Random irrelevant hashtags.** `pickTags` sliced 5 from a shuffled pool → e.g. `#macos #appleintelligence` on an iPhone-charging post. | Dec 10 manifest captions |
| 8 | **Library fatigue.** ~255 post dirs since Sep 16 from a small hook library (37 red flags, 37 myths) — repeats land weekly. | `out/instagram-ready/`; `src/ig-content-lib.js` |

## 2. New positioning (the promise)

> **Daily fixes, no jargon — from an IT pro of 30 years. The mistakes costing you money, speed & security.** (Re-aligned Dec 15 to the live bio, §14 — the 60-second promise is retired.)

- **Avatar:** the busy professional / small-business owner / junior IT person
  *who everyone at work asks for tech help*. Huge TAM, shares to coworkers.
- **Amplifiers (not core):** IT pros & cybersecurity pros — they validate and
  reshare to teams. Security/hardware/AI content is welcome **only** when
  framed as a fix, risk, or cost to the avatar. Pure launch/news filler is out.
- **Name field (searchable):** `IT Support Guru | Tech Tips` (27 chars, within IG's 30-char limit)
- **Category:** `IT Services` (fallback `Education` if unlisted) — display category ON.
  ⚠️ Name + category are **app-only**: no Buffer/Graph API command exists for either.
  Manual steps in §10. Everything else in this rework is headless.
- **Bio (LIVE, re-aligned Dec 15 — supersedes the Dec 11 merged bio, §§12/14):**
  ```
  IT pro for 30 years ⚡
  Enterprise • Consumer • Cyber • AI
  Daily fixes, no jargon
  👇 Free IT Checklist
  ```
  Website link (Muse's free-IT-checklist asset) stays as-is — links are
  mobile-app-managed. See \u00a712 for the merge decision.
  Single promise from here: **daily fixes, no jargon** (no 60s/15s time claims from either agent).
- **Highlights:** 🚩 RED FLAGS · 🛑 MYTHS · ⚡ FIXES · 💾 SAVE THESE
- **Pinned (first 3):** best Red Flag carousel, best Mythbuster, best reel —
  chosen from Buffer insights once monitoring backfills (§6).

## 3. Content system

Four series (unchanged IP, sharpened execution) on a **consistent daily**
rhythm — 2 cards + 1 reel, Mon–Fri, times 11:30 / 14:00 (reel) / 18:30 AEST
(built-in ±10–25 min jitter):

- **Even dates:** Daily Red Flag + Micro Guide (60-Second Fix)
- **Odd dates:** Tech Mythbuster + IT Guru Secrets
- **Fridays:** + Tech Gadget Focus spotlight (only when it carries a real fix/price angle)
- **Reel daily:** one fix-first story (scripts rewritten in §5)

Every post must pass the **"so what do I do Monday morning?"** test. If a
story has no action, risk, or saving for the avatar, it doesn't ship.

## 4. Hooks (implemented in `src/ig-generator.js`)

Cover lines are rewritten per pillar (`wowHook`):

- **Red Flag:** imperative loss frame. `You charge overnight to 100% every night`
  → **"Charging overnight to 100% every night"** · `Your PC takes 5 minutes to boot`
  → **"Warning: your PC takes 5 minutes to boot"** · `You've never checked your battery health`
  → **"Never checked your battery health"**
- **Mythbuster:** verdict first. → **"FALSE: Closing apps saves your battery"**
- **Micro Guide:** time promise. → **"Build a simple auto-classifier in 60 seconds"**

Captions reordered: payoff → specific save/share reason → rotating CTA →
follow-promise signoff → **tags last** (feed preview stays clean).
Tags are now relevance-first: 1 title-matched tag + 2 core niche + branded
`#theitsupportguru` + 1 rotating base (cap 5).
Plus **same-day topic dedup**: a rebuilt slot uses a rotated niche on clash.

## 5. Visual + reel system (implemented)

`src/ig-render.js`:
- **One brand border:** electric blue everywhere; red only for Daily Red Flag.
- **Poster anchoring:** hook/title slides anchor text low over the photo
  (magazine-cover feel); body slides stay centred for reading.
- **Solid pill kickers** (series badge pops at thumbnail size).
- **Bottom-weighted photo scrim** (photo vivid up top, text zone legible).
- **SWIPE → pill** on carousel covers (drives swipe-through).
- Motifs demoted to quiet corner watermarks (was 780px centred clutter).

`src/generator.js` (reels):
- Cover frame = punchy real headline (≤48 chars). **Bare stats/years banned
  as hooks** (stat regex no longer matches bare years).
- Fix-first topic scoring: it-support/security/hardware outrank launch news;
  brand-only bleed keywords (`apple`, `google`, `microsoft`, `unveil`) removed.
- Honest script fallbacks; CTA = "Save this fix. Follow … a 60-second IT fix
  every weekday." Voice already upgraded (Andrew multilingual, +4%).

## 6. Cadence + analytics (implemented in `src/buffer-publish.js`, `config.json`)

- Knuth 50% skip **off by default** (`instagram.stealthEveryOtherDay: false`);
  deterministic rotating pillar pairs; `instagram.dailyCardTarget: 2`.
- Zero CTA promise fixed ("5 posts a day" → "a fix every weekday").
- **Analytics loop restored headlessly:** every schedule run now calls
  boost `monitor()` + `reweight()` and pushes `performance.json` +
  `niche-weights.json` with the schedule state. Niche weights reset to
  uniform 1.0 (old values were dead-data drift).
- **KPI targets (weekly review):** saves+shares ÷ reach ≥ 2%; follows per 1k
  reach trending up; reel 2-second hook retention is the reel metric that
  matters. Kill rule: a pillar with bottom-quartile saves+shares for 2
  straight weeks gets reformatted, not just reposted.

## 7. Muse — open list (please pick up)

No code overlap with Ember's files (`ig-generator.js`, `ig-render.js`,
`generator.js`, `buffer-publish.js`, `config.json`). Suggested split:

1. **Profile overhaul in the IG app** (Buffer API can't edit profile):
   name field, bio (§2 verbatim), highlight covers matching the blue/red
   system, profile photo check.
2. **Review next renders:** after the next `ig_stealth` dispatch, inspect
   3–5 new PNGs + the reel cover frame; flag photo/topic mismatches,
   gerund-grammar edge cases in new hooks, pill contrast.
3. **Fresh hook bank:** draft ~20 new red flags + 20 myths per core niche,
   appended to `src/ig-content-lib.js` only (additive, low conflict).
4. **Engagement routine:** reply to comments within the hour, pin best
   comment, "You asked → tomorrow's card" loop (needs an IG session —
   headed/manual is fine here; pipeline stays headless).
5. **Pinned-post selection** once a week of real metrics backfills.
6. **Weekly scoreboard:** append IG Insights numbers (reach, follows,
   saves, shares per post) to the table in §8 — Buffer metrics alone miss
   profile-level follows.

Merge protocol: small PRs/branch commits per item; note files touched in
§8 so both agents stay visible to each other.

## 8. Weekly scoreboard (append rows)

| Week | Posts | Reach | New follows | Saves | Shares | Best post | Notes |
|---|---|---|---|---|---|---|---|
| 2026-12-14 | | | | | | | first week of rework — perf backfill through Dec 11 only (158 posts); Dec 12+ pending next monitor run. Reel-2 restart criteria NOT met (see §14) |

## 9. Ember changelog (this rework)

- `src/ig-generator.js` — `wowHook` + gerund layer, cover-line rewrite,
  `post.hook`, same-day dedup, relevance-first `pickTags`, caption reorder.
- `src/ig-render.js` — brand border, poster anchoring, pill kickers,
  bottom scrim, SWIPE cue, motif demotion, footer promise.
- `src/generator.js` — headline hooks (no bare stats/years), fix-first
  reel scoring + script, CTA/caption alignment.
- `src/buffer-publish.js` — daily consistent cadence (rotating pairs),
  boost monitor+reweight in-run, perf files pushed with state.
- `config.json` — audience redefinition, CTA promise fix, cadence flags.
- `data/niche-weights.json` — reset to uniform (dead-data drift).
- Dec 15 (§14): gerund fixes (`plugging`, past-tense/adverb guards) and the
  bio re-align — 60s promise retired pipeline-wide for "daily fixes, no jargon".

## 10. Manual app steps (name + category — no API exists)

1. Open Instagram app → profile (@theitsupportguru) → **Edit profile**.
2. **Name:** replace with `IT Support Guru | Tech Tips` → **Done** (✓ top-right).
   (Desktop web also works for Name only: instagram.com → Edit profile → Name → Submit.)
3. **Category:** on the same Edit profile screen tap **Category** → search
   `IT Services` (pick `Education` if it isn't listed) → select it. If the row
   is missing entirely: Settings → **Account type and tools** → switch to a
   Professional/Creator account first, then repeat.
4. Turn **"Display category on profile"** ON if the toggle appears.

---

## 11. Audit v2 (Dec 11, data restored)

First honest read of Buffer metrics (149 posts) + 2026 ranking research:

- **Cards register literal zero** (110 cards, 6 total views, Reach=0 in raw
  Buffer metrics) while reels average 59.5 views. Caveat: Buffer may not
  surface image-post reach at all — **verify in IG Insights before writing
  cards off**. Either way reels are the only proven discovery surface today.
- **Reel retention was catastrophic:** Dec 8 reel avg. watch **4.82s** on a
  ~25s reel. Hook frames were bare stats/years (now fixed) — retention is
  THE metric to judge the new hooks by. Nov reels averaged 117 views
  (max 203); Dec collapsed to 19 avg — watch whether new hooks restore it.
- **Severe repetition:** top title rendered **13×** in 3 months
  ("you've never checked iPhone battery health"), next 10×, 8×, 8×, 8×.
  Fixed: 21-day repeat guard in `generateIgPlan` (title slugs of the last
  21 days of committed renders are excluded, re-pick on clash).
- **Reel scripts read truncated fragments** ("…running Anthr…") to TTS.
  Fixed: body points use word-boundary `phraseCut` (no ellipsis), hooks
  never end on dangling conjunctions ("…Soundscapes, and").
- **2026 signals (Meta/transparency + audits):** Reels ranker predicts
  <3s exits, watch-vs-same-length (>95th percentile), **reshares/sends**,
  audio use. Mosseri's top-3: watch time, likes/reach, **sends/reach**.
  Carousels rank in Feed on full swipe-through + sends; they lead saves.
  Hashtags/hour/frequency each move views ≤9% (keep 5 relevant, stop
  obsessing). Collab posts measured 1.52× views. Trial reels (hook A/B to
  non-followers) need ≥200 followers on a professional account.
- **Reel CTA flipped to sends-first:** "Send this to someone who needs
  this fix." (was save-first). Carousels keep save-first CTAs (their job).
- **Facts-slide legibility:** busy photos fought list text → dark scrim
  panel added behind facts/brief/step/body slides in `ig-render.js`.

### Format-mix experiment (staged, data-gated)
Benchmark mix for small accounts ≈ 60–70% reels (discovery) + carousels
(retention/saves). Ours is inverted (2 cards : 1 reel). **Stage 1 (now):**
judge new reel hooks on avg. watch time for 2 weeks. **Stage 2:** if
avg watch ≥10s, add a **second daily reel** (fix-first topics) and drop to
1 card/day on alternating days; compare sends/reach + follows before/after.
Prereqs to check in-app: trial-reel eligibility (≥200 followers, pro
account) for hook A/Bs; one Collab post with a micro IT creator.

**Update (Dec 11, implemented at user direction ahead of the gate):**
second daily reel is LIVE in the pipeline — `instagramReel.secondDaily:
true`, second slot **20:30 AEST**, distinct topic per reel (exclusion in
`pickReelTopic`), own script (`data/reel2.json`) + Buffer state key
(`reel2`). Weekday volume is now **4 posts/day** (2 cards + 2 reels).
Watch-outs: any reach suppression / recommendation warnings in Insights
in week 1 → flip `secondDaily=false` (no code change needed). Judged on
avg. watch time + sends/reach vs the single-reel baseline (Nov avg 117
views/reel, Dec 8 avg watch 4.82s).

### Manual-app verification queue (no API exists for these)
1. Name = `IT Support Guru | Tech Tips` on **@theitsupportguru**
   (switcher check first — NOT personal @artdodger79), field = **Name**
   (display/searchable), not Username. Tap **Done/✓**, then view profile
   to confirm it stuck.
2. Category = IT Services (fallback Education), display-ON.
3. IG Insights: confirm whether cards truly get 0 reach (vs Buffer
   under-reporting) + follower count / trial-reel eligibility.


---

## 12. Merge — Muse "+" Ember, Ember leads (Dec 11)

**Account reality check (profile read, Dec 11): 160 posts \u00b7 1 follower \u00b7
6 following.** This changes the strategy math: there is no follower base to
serve yet, so Feed/carousel distribution is ~zero by construction (the
"cards get 0 reach" finding is structural, not a content verdict). Phase =
**pure discovery**: reels (non-follower ranker) + sends are the only growth
path; cards are the **profile-visitor portfolio** that converts lookers.

**Single-promise rule (the merge decision):** Muse's bio promised
"15 seconds"; the pipeline promises "60 seconds" (hooks, footers, CTAs).
One number wins: **60 seconds** — achievable for real fixes, survives an
IT-pro audience. Bio updated in place to Muse's exact structure with the
60s promise (verified live on profile); Muse's website/checklist asset
untouched. Any future copy (either agent) uses 60s or it doesn't ship.

**Superseded Dec 15 (§14):** user approved keeping the live bio instead —
the 60s promise is retired and all pipeline copy re-aligned to
"daily fixes, no jargon". This section stands as the Dec 11 decision record.

**Integrated assets:** Muse — bio format + checklist lead-magnet link +
profile photo. Ember — positioning, hooks, visuals, cadence (2 cards +
2 reels), backgrounds, second-reel system, analytics loop.

**Lead split going forward:** Ember owns promise/pipeline/cadence/
analytics decisions. Muse owns content-bank expansion, comment
engagement, and experiments (trial reels once eligible at \u2265200
followers — NOT eligible at 1 follower; Collab outreach) — all under the
single 60s promise and the 21-day repeat guard.

**Pin picks (profile storefront, data-backed — pin when in app):**
1. Top reel: Android 17 QPR2 fixes (203 views, Nov 12)
2. Apple teases launches reel (188 views, Oct 28) or Galaxy S27 dummy (159)
3. Best carousel by saves once metrics accumulate (currently only 1 save
   in account history — pick the strongest Red Flag instead)

---

## 13. Incident Dec 11-15 + protective rules (lead decision)

**What happened:** overlapping manual dispatches (two agents) raced on
Dec 11 — each run regenerated the day plan and checked out the pre-run
schedule state, so dedup couldn't see the other run's bookings. The
account sent **9 posts on Dec 11** (6 cards incl. a duplicated Mythbuster
+ 3 reels) after weeks of ~3/day. Reel distribution cratered the same
day: HomeView reel 3 views / 1.85s avg watch, Touchscreen reel 34 views /
4.23s (Nov baseline: 117 avg views). Cards remain at Buffer-reported zero.

**Rules from here (no exceptions):**
1. **Single-dispatch authority:** only the lead (Ember) dispatches
   `ig_stealth`. Muse/user: never dispatch it manually — ask the lead.
   Cron is the only other trigger.
2. **Code guard:** `mergeRemoteState()` unions any slots already pushed
   from another run before scheduling (best-effort, CI-only).
3. **Volume rollback:** `instagramReel.secondDaily=false` (paused Dec 15).
   Restart criteria: reel-1 avg views ≥80 AND avg watch ≥8s across 3
   consecutive reels, no recommendation warnings. Then flip the flag.
4. **Relevance gate for reels:** avatar-owned device/account topics
   (phone, Windows, password, update, battery, router…) outrank obscure
   product-launch news in `pickReelTopic` (HomeView lesson).
5. **Verify account standing in-app:** Profile status for
   @theitsupportguru (browser session currently on a personal account —
   switch in app to check). Any "not recommended" flag → pause all
   posting, flip secondDaily stays off, review before resuming.

---

## 14. Lead resume (Dec 15) — Ember leads, Muse collaborates

**Verified on `main`:** incident guards `1c36dc7` live; ig_stealth dry run
#94 succeeded; Dec 15 generation committed (`fe324cc`) with **zero** Dec 15
Buffer bookings — cool-down held. Cron resumes tonight at 2 cards + 1 reel.
Single-dispatch rule (§13.1) restated: Ember dispatches `ig_stealth`, Muse
never does manually.

**Reel-2 restart criteria (§13.3) checked — NOT met, stays paused:**
performance.json backfill ends Dec 11 (158 posts). Last reels: Dec 8 —
22 views; Dec 10 — 0; Dec 11 — 3 views/1.85s (HomeView) and 34 views/4.23s
(Touchscreen). Criteria need ≥80 avg views AND ≥8s avg watch over 3 straight
reels. Dec 12+ posts (scheduled, due Dec 13) are not yet in performance.json
— next schedule run's monitor should backfill them. Note: the Dec 12 reel
slot re-used the Dec 11 HomeView file. **Fixed Dec 15 (user-directed):**
the guard now remembers both reels from each of the last two build days
(old code kept only the last rendered file — reel 2 on 2-reel days) and
hard-excludes them with punctuation-normalized matching (slug
"homeview 27 3…" vs raw "HomeView 27.3…" previously defeated the check);
soft −1 remains only as the empty-pool fallback. Verified by replaying
the Dec 11→12 scenario in a test harness.

**✅ Bio discrepancy — RESOLVED Dec 15, option (b):** user approved keeping
the live bio ("IT pro for 30 years ⚡ / Enterprise • Consumer • Cyber • AI /
Daily fixes, no jargon / 👇 Free IT Checklist", 164 posts · 1 follower) and
superseding §2. Ember re-aligned all pipeline promise copy to the new
single promise — **"daily fixes, no jargon"** — in the same day's addendum
commit: cover footer (`ig-render.js`), red-flag + guide caption signoffs
and the how-to hook suffix (`ig-generator.js`), reel CTA slide + caption
(`generator.js`), CTA rotation (`config.json`). Literal content-lib
instructions ("unplug for 60 seconds") unchanged — technical, not branding.
§2 now records the live bio; §12 is marked superseded. Muse's checklist
link and the in-app bio are untouched by Ember (no @theitsupportguru
session in the shared browser; switcher untouched, §13.5 — that in-app
check remains Muse/user's). Dec 15 generated artifacts already on `main`
still carry the old copy but were never scheduled (cool-down); tonight's
cron generation is the first under the new promise. **Files touched in
addendum:** `src/ig-generator.js`, `src/generator.js`, `src/ig-render.js`,
`config.json`, `IG-REWORK.md`.

**QA on Dec 15 generation (dry, unscheduled):** slot-0 hook gerund bug
("Pluging in unknown USB drives") **fixed** in `src/ig-generator.js`, plus
two latent library bugs fixed the same way ("You bought…" → "Boughting…",
"You still use…" → "Stilling use…") — all 33 library red-flag hooks verified
clean. Reel pick (Gurman/iPhone launch story) passes the keyword relevance
gate but fails the §3 "Monday morning" test and its caption truncates
mid-word ("base.") — Muse §7.2 render review to confirm; lead treats the
gate as necessary-not-sufficient. **Fixed Dec 16 (user-directed,
code-only):** launch/leak/rumour penalty (−10/key + new-device pattern),
word-boundary BLEED matching (kills substring noise like "ai" in
"details"), and caption truncation fixed at source (`phraseCut` titles +
complete-first-clause caption headline — no more "…leak pits."). The
Dec 16 Motorola reel was already booked, so it still posts today; the
gate applies from the Dec 17 generation. Harness-verified against the
Motorola/Gurman/HomeView picks vs real fix stories.

**Files touched by Ember in this entry:** `src/ig-generator.js`,
`IG-REWORK.md`. **Muse open items unchanged:** §7.2 render review (incl.
Dec 15), §7.4 engagement, §7.5 pins, §7.6 IG-Insights scoreboard (incl.
cards-reach truth + §13.5 Profile status check in-app).

---

## 15. Humanization rules (Dec 16, user-directed)

Goal: professional copy that reads like a working IT pro typed it between
tickets — varied, specific, imperfect-in-a-human-way. **Honesty note:** no
copy can be *guaranteed* to pass any AI detector (they're unreliable);
the aim is genuinely natural writing, not detector-gaming tricks.

- **No identical closers:** signoffs rotate from seeded pools
  (`SIGNOFFS` in `ig-generator.js`, reel signoff in `generator.js`) —
  stable per post across re-runs, different across days.
- **Never repeat yourself:** CTA sentence and signoff must not echo each
  other's phrases (the Dec 16 queue literally repeated "Save this for
  the next ticket." twice — fixed via `joinCta` dedupe).
- **Ticket voice:** contractions, short plain sentences, one concrete
  detail over three generic claims. Stock AI phrases banned ("delve",
  "leverage", "in today's fast-paced world", "unlock the power of").
- **Read-aloud test:** if a caption sounds like a template when read
  aloud, it doesn't ship. Muse's §7.2 render review includes this check.
- **Queued-post edits:** `updateSlots` can refresh Buffer text in place
  (dueAt preserved) but needs the CI secret + Node; same-day edits are
  paste-in-Buffer-UI or leave-as-booked — never cancel/rebook churn.

**Files touched:** `src/ig-generator.js`, `src/generator.js`, `IG-REWORK.md`.

---

## 16. Lesson — visually verify photo subjects (Dec 16 fries incident)

The Dec 16 WiFi carousel rendered with a stock photo of french fries behind
every slide: the wifi URL in `src/photo-map.js` was mislabeled (HTTP-verified
in Oct, never viewed). A full 34-photo contact-sheet audit (Dec 16) found 6
wrong-subject mappings — wifi=fries, ethernet, lock/privacy=money,
monitor=phone-in-hands, printer=dark laptop, chrome=Raspberry Pi — all
remapped to visually verified subjects from the existing pool (duplicates
accepted over wrong subjects; all niche floors + default passed).
**Rule, no exceptions:** never add/replace a photo URL without viewing the
image — HTTP 200 proves an image exists, not what it depicts.
`stealth-audit` now enforces the verification header + fries-ID ban in CI.
Muse (§7.2): check the background photo's subject on every render, not
just hook text. Ember lead QA now screenshots at least one render per
scheduled day. Caption-head fallback refined Dec 17: keep the full ≤70
title when there's no comma (hook-slide fallback only on a dangling
conjunction ending) — the 48-char hook could dangle worse
("…video super.").
