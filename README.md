<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/logo-dark.svg">
    <img src="assets/logo-light.svg" alt="Foodie Decoder" width="440">
  </picture>
</p>

<p align="center"><strong>Paste a recipe link, photo, dish name, or barcode → get an editable ingredient list → see per-serving nutrition, who in your household has a food conflict and why, what it costs against your weekly budget, and a lower-risk, cheaper swap.</strong></p>

<p align="center">
  <img alt="HackTheCure 2026" src="https://img.shields.io/badge/HackTheCure-2026-635BFF">
  <img alt="Track 5" src="https://img.shields.io/badge/Track%205-Nutrition%20%26%20Food%20Security-0A0A0A">
  <img alt="Tests" src="https://img.shields.io/badge/tests-339%20passing-067647">
  <img alt="License" src="https://img.shields.io/badge/license-GPL--3.0--or--later-635BFF">
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-7.1-3178C6">
</p>

---

> [!WARNING]
> **Hackathon project — built for HackTheCure 2026 · Track 5: Nutrition & Food Security.**
> This is a hackathon demo, not a medical device or production health service. **Do not enter your real personal or health information.** Use the demo household or made-up names, ages, conditions, and allergies. Profiles stay in your browser's `localStorage` only — no accounts, no analytics, no server-side health data.

---

## Live demo

**Try it:** <https://foodie-decoder.vercel.app> — deployed on Vercel (static Vite app + bundled Hono serverless API at `/api/*`).

The demo household, paste parser, manual entry, dish-name generation, Open Food Facts barcode lookup, online USDA lookup, and image vision fallback work on the live URL. URL extraction falls back to **Paste recipe text instead** on Vercel because `yt-dlp`/`ffmpeg` child processes are not available in the serverless runtime; run locally for full YouTube/TikTok extraction. The GitHub repo website link and Production deployment link point to the same URL.

---

## Table of contents

- [Live demo](#live-demo)
- [The problem](#the-problem)
- [What it does](#what-it-does)
- [Screenshots](#screenshots)
- [How it works](#how-it-works)
- [Safety rules](#safety-rules)
- [Data sources and attribution](#data-sources-and-attribution)
- [Getting started](#getting-started)
- [Testing and verification](#testing-and-verification)
- [Privacy and security](#privacy-and-security)
- [Limitations and roadmap](#limitations-and-roadmap)
- [Hackathon](#hackathon)
- [License](#license)
- [Documentation](#documentation)

---

## The problem

A parent with a diabetic 12-year-old and a milk allergy in the house sees a recipe video. Finding out *"can she eat this, and can we afford it?"* normally means reading the caption, looking up eight ingredients on a nutrition site, doing per-serving math, guessing the cost, and hunting for a substitute. Nobody does that consistently.

**Foodie Decoder** answers those questions in one guided flow. A deterministic rules engine — not an AI guessing about allergies — decides every verdict, cost, and swap.

## What it does

| Step | Screen | What you can do |
|---|---|---|
| 1 | **Household Profile** | Add each person you cook for (name, age, allergies, conditions) and a weekly food budget. Stored in browser `localStorage` only. |
| 2 | **Input** | Paste a YouTube/TikTok link, upload a recipe or label photo, type a dish name, enter a packaged-product barcode, paste recipe text, or enter ingredients manually. |
| 3 | **Ingredient Review** *(mandatory)* | Check and edit every row: name, quantity, unit, confidence, food match, and uncertainties. Unmatched ingredients can be looked up in USDA FoodData Central (allergen data stays unverified). |
| 4 | **Verdict** | Per-serving nutrition panel, per-member **DANGER / CAUTION / UNKNOWN / OK** cards with a plain-English *"Why this is DANGER for Ayesha"* breakdown (per-flag heading, evidence, action, and *"What to do next"*), plus cost per serving against the weekly budget. |
| 5 | **Swaps** | *"Swap X → Y"* cards with cost delta and allergens removed/added. Applying a swap re-runs the engine. Swaps that would introduce an allergen someone in the household has are disabled as **not suitable**. |

**Guided onboarding for first-time users:** a welcome modal launches a 6-step interactive spotlight tour (load the demo family → pick a recipe → check ingredients → read the verdict and why → try a swap → done). Every screen also includes a *"How this screen works"* 3-step card, and the tour replays anytime from **Guide** in the header.

**Design:** black-and-white editorial UI with tactile 3D buttons, extruded cards, raised chips/tabs, inset inputs, floating 3D header art, and purple (`#635BFF`) used casually for edges, focus rings, links, and progress. The **Bowl in Brackets** mark (Indigo `#635BFF` symbol + Ink `#0A2540` wordmark) anchors the brand. Status colors are reserved for verdicts and always pair an icon + text + color.

## Screenshots

| Guided tutorial | Household profile |
|---|---|
| ![Welcome tutorial](assets/screenshots/01-welcome-tutorial.png) | ![Household profile](assets/screenshots/02-household.png) |

| Recipe input | Ingredient review |
|---|---|
| ![Recipe input](assets/screenshots/03-input.png) | ![Ingredient review](assets/screenshots/04-review.png) |

| Verdict and cost | Why this verdict — per person |
|---|---|
| ![Verdict summary and cost](assets/screenshots/05-verdict.png) | ![Detailed verdict explanations](assets/screenshots/06-verdict-details.png) |

| Lower-risk, cheaper swaps | Mobile verdict (390 px) |
|---|---|
| ![Swaps](assets/screenshots/07-swaps.png) | <img src="assets/screenshots/10-mobile-verdict.png" alt="Mobile verdict" width="300"> |

**Hackathon notice, attribution, and license in the site footer:**

![Footer with hackathon notice and GPL license](assets/screenshots/08-footer.png)

## How it works

![Foodie Decoder workflow diagram](assets/workflow.svg)

The **LLM only extracts ingredients into a fixed JSON schema** (and can read text from images/videos). It never decides whether a recipe is okay for a person. All allergen checks, nutrition thresholds, cost math, and swap conflicts run in a deterministic, tested TypeScript engine in `shared/`.

| Layer | Technology | Responsibility |
|---|---|---|
| Frontend | React 19, Vite 8, TypeScript 7, Tailwind CSS 4, Inter Variable, lucide-react | Five-screen guided app, 3D black/white/purple design, client-side rules engine, `localStorage` household |
| API server | Node, Hono 5, zod, tsx | Thin API for extraction (`yt-dlp`, `tesseract.js`, optional OpenAI-compatible LLM), USDA FDC and Open Food Facts lookups, JSON cache, per-IP rate limit, static `dist/` serving |
| Shared engine | Pure TypeScript in `shared/` | Ingredient parsing, catalog resolution, unit conversion, nutrition thresholds, cost engine, swap conflict filtering, verdict generation |
| Data | JSON files in `data/` | 133 catalog foods, 114 prewarmed FDC entries, 19 documented overrides, 129 price entries, 25 swap rules, 3 demo recipes |
| Tests | Vitest | 339 tests across 22 files: rules matrix, API contract, extraction/OCR/LLM/yt-dlp/OFF/FDC adapters, copy scan, storage, format guards |

**Extraction pipeline:**

- **URL** — `yt-dlp` reads title/description (and transcript when available); the LLM or deterministic parser turns it into ingredients. YouTube and TikTok only, host-allowlisted.
- **Image** — `tesseract.js` OCR with confidence scoring; low-confidence OCR falls back to LLM vision when a key is configured. Nutrition-label screenshots are detected and routed to the barcode field.
- **Dish name** — optional LLM generates a typical recipe with estimated quantities and an *Estimated recipe* badge; known demo dishes match locally.
- **Barcode** — Open Food Facts v3 product lookup adds a packaged product as one editable row with allergen/trace tags and per-100 g nutrition. Missing tags become **UNKNOWN** for allergy members, never OK.
- **Paste / manual** — deterministic parser and fully manual editing always work, offline, with no API keys.
- **Online USDA lookup** — unmatched ingredients can be looked up in FoodData Central from Review; online matches carry `allergensUnknown: true` and stay **UNKNOWN** for allergy members.

## Safety rules

- **Never outputs "safe."** `OK` always reads *"No known conflict — still check the label."*
- **Low confidence or unmatched ingredient → UNKNOWN** (*"Could not verify — treat as may contain; check the label."*), never OK.
- **"May contain" / traces → CAUTION at minimum**, never OK.
- **Packaged product with missing allergen tags → UNKNOWN** for allergy members, never OK.
- **Milk allergy ≠ lactose intolerance.** A milk allergy blocks any dairy (DANGER); lactose intolerance is dose-based using lactose grams per serving (NIDDK: many people tolerate ~12 g).
- **Diabetes:** CAUTION at ≥10 g added sugars/serving (FDA 20% DV) or ≥45 g carbs/serving (3 carb choices; heuristic).
- **Hypertension:** CAUTION at ≥460 mg sodium/serving (FDA 20% DV).
- **Review is mandatory** before analysis; every extracted value is editable.
- **Failures never dead-end:** URL/OCR/LLM/barcode errors always show a clear reason plus *Paste recipe text instead* / manual entry.
- **Disclaimer visible on results:** *"Foodie Decoder is decision support, not medical advice. Always check the product label and follow your clinician's guidance."*

| Status | Meaning | Example |
|---|---|---|
| **DANGER** | Contains an allergen someone in the household has | Milk protein from whole milk or butter for a milk allergy |
| **CAUTION** | Traces, or a screening value is high | Sodium 834.7 mg per serving (36% DV) for hypertension |
| **UNKNOWN** | Ingredient or nutrition/allergen data could not be verified | Unmatched "curry paste" or low-confidence extraction |
| **OK** | No known conflict found in the available data | *"No known conflict — still check the label."* |

## Data sources and attribution

- **Nutrition:** U.S. Department of Agriculture, Agricultural Research Service. **FoodData Central**, 2019. <https://fdc.nal.usda.gov> — public domain (CC0 1.0).
- **Packaged products:** Data from **Open Food Facts** contributors, available under the **Open Database License (ODbL)**. (c) Open Food Facts contributors — <https://world.openfoodfacts.org/terms-of-use>.
- **Thresholds:** FDA Nutrition Facts Label Daily Values; NIDDK lactose intolerance guidance; American Diabetes Association carb-counting guidance.
- **Budget context:** USDA FNS Thrifty Food Plan (Oct 2026, $236.50/week for a family of four); SNAP FY2027 maximum allotments; SNAP average monthly benefit (May 2026 data, $190.94/person ≈ $44/week).
- **Prices:** static U.S. price table (129 entries) seeded from USDA ERS/BLS Average Price Data (Nov 2026) plus labeled supermarket estimates. No real-time grocery API in this build.

## Getting started

**Requirements:** Node 20+ and `pnpm` (tested with Node 26.13.0, pnpm 9.15.9). Live URL extraction additionally uses `yt-dlp` and `ffmpeg` on `PATH`; everything else — demo recipes, paste parser, manual entry, barcode lookup, image OCR — works without them.

```sh
pnpm install
cp .env.example .env     # optional keys; demo, paste, and manual entry work without any
pnpm dev                 # API on http://localhost:8787 + Vite on http://localhost:5173 (proxies /api)
```

Or run the production build:

```sh
pnpm build
pnpm start               # serves dist/ + /api/* on http://localhost:8787 with SPA fallback
```

**Useful commands:**

| Command | What it does |
|---|---|
| `pnpm dev` | API server (8787) + Vite dev server (5173) |
| `pnpm dev:api` / `pnpm dev:web` | Run either side alone |
| `pnpm typecheck` | `tsc --noEmit` |
| `pnpm test` | Vitest — 339 tests across 22 files |
| `pnpm data:check` | Validate catalog / FDC cache / overrides / prices / swaps |
| `pnpm data:refresh` | Prewarm the FDC cache from `data/ingredients.json` (needs `FDC_API_KEY`) |
| `pnpm build` | Typecheck + production Vite build into `dist/` |
| `pnpm start` | Serve `dist/` + API on port 8787 |

**Environment variables (server-side only — never commit `.env`, never prefix with `VITE_`):**

| Variable | Purpose | Notes |
|---|---|---|
| `FDC_API_KEY` | USDA FoodData Central API key | Optional; online lookup and `data:refresh` only. Without it, unmatched rows stay UNKNOWN while cached foods work. |
| `LLM_API_KEY` | OpenAI-compatible extraction LLM key | Optional. Default provider: Google AI Studio Gemini (`gemini-3.5-flash-lite`) via its OpenAI-compatible endpoint. Without it, extraction falls back to the deterministic parser and demo recipes. |
| `LLM_BASE_URL`, `LLM_MODEL` | Provider endpoint and model | Default to Gemini OpenAI-compatible endpoint and `gemini-3.5-flash-lite`. |
| `OFF_USER_AGENT` | Open Food Facts User-Agent | Required by OFF; use a contact email you are comfortable sending. |
| `OFF_BASE_URL` | Open Food Facts base URL | Defaults to `https://world.openfoodfacts.org` in `.env.example`; staging `https://world.openfoodfacts.net` is supported (Basic auth is sent automatically for that host). |
| `PORT` | API/production server port | Default `8787`. |
| `FOODIE_CACHE_FILE`, `YTDLP_PATH` | Optional overrides | JSON cache path (default `.cache/foodie-cache.json`) and yt-dlp executable path. |

**Demo mode / offline:** the 3 demo recipes, demo household, 133-item catalog, prewarmed FDC cache, and price/swap tables are bundled or cached, so the full demo flow — household → recipe → Review → Verdict → Swaps — works offline with zero API keys. Live extraction calls send only the recipe link, text, image, dish name, or barcode to the local server.

**Deploying to Vercel:** the repo includes `vercel.json`, `.vercelignore`, `server/vercel-entry.ts`, and `scripts/build-vercel-api.mjs`. `pnpm build` builds `dist/`; `pnpm build:vercel-api` bundles the Hono API into `api/index.js`; `vercel.json` rewrites `/api/*` to the function and all other paths to the SPA. Set the server env vars in the Vercel project's Production environment and run `vercel deploy --prod`.

## Testing and verification

- `pnpm data:check` — 0 errors / 0 warnings (133 catalog items, 114 cache entries, 19 overrides, 129 prices, 25 swaps)
- `pnpm typecheck` — clean
- `pnpm test` — **339/339 passing across 22 files**
- `pnpm build` — production build clean (557 kB JS / 156.7 kB gzip)

A real-user audit was run in fresh headless Chrome profiles at 1440 / 768 / 390 / 360 px, covering: first-visit tutorial and replay; household validation/add/remove/persistence and corrupt-storage recovery; demo verdicts and detailed explanations; Sources modal keyboard trap; swap apply/undo and blocked swaps; live YouTube URL, dish name, image OCR+LLM, label detection, barcode (found, not found, missing allergen data), paste parser, low-confidence confirmation, qty/unit edits, manual entry, online USDA lookup; offline demo/paste/manual flows and fallbacks; mocked 500/429/502 error paths; real rate limiting; privacy checks (no household data in API requests, no external browser calls); keyboard navigation and reduced motion; and secret scans (no keys in `dist/`, repo, or docs; `.env` never tracked).

**Measured timings (Jan 2, 2027):** cached demo flow recipe → Review → Verdict **1.8 s**; local paste parse **0.02 s**; fresh live dish **1.4 s**; live image OCR+LLM **2.5 s**; live barcode **1.0–3.0 s**; online USDA lookup **0.9–3.0 s**; fresh YouTube URL **19 s** (cached 0.2 s). No "10 seconds" guarantee is claimed — measure and report actual times.

## Privacy and security

- **Household health data stays in browser `localStorage`** (`foodiedecoder.v1.household`); it is never sent to the LLM or any external API.
- **API requests carry recipe fields only** — extraction sends `type/url/text/dishName/imageBase64/imageMime`; barcode lookup sends `barcode`; online lookup sends ingredient `names`. Verified across 16 POST bodies in the browser audit: zero household names, ages, allergies, conditions, or budget fields.
- **No analytics, no accounts, no third-party browser requests** — fonts and icons are bundled locally.
- **Secrets are server-side only** — `.env` is gitignored and never committed; `dist/` contains no key names or values; server error messages never echo API keys.
- **API hardening** — zod request validation, 10 MB body cap, JSON error envelope with fallbacks, host allowlist for URL extraction, 20 requests / 10 minutes per IP rate limit with `Retry-After`.
- **UI safety** — copy scan test forbids "safe"/"allergy-free"/"guaranteed"/"100%" in UI, data, and server strings; no raw hex in TSX; accessible focus states, focus-trapped modals, skip link, 44 px touch targets, and reduced-motion support.

## Limitations and roadmap

- **A video is not a label.** Quantities are vague ("a splash"), so every extraction shows confidence and uncertainties, and the Review screen is mandatory.
- **URL extraction is best-effort.** TikTok/YouTube change frequently and can block automated access; paste text, screenshot OCR, dish name, demo recipes, barcode lookup, and manual entry are first-class fallbacks.
- **Open Food Facts is crowd-sourced.** Missing allergen or nutrition tags stay UNKNOWN, never "free from."
- **Swap coverage is not exhaustive.** The table covers common allergens, sodium, added sugars, and lactose. For example, sesame oil and sesame seeds have no direct one-click swap yet, so a sesame allergy stays DANGER until you edit the ingredients.
- **Static U.S. prices.** Regional pricing, other currencies, and a live grocery price API are future work.
- **Rate limit.** 20 API requests per 10 minutes per IP; the UI gives a friendly message and paste/manual fallbacks if exceeded.
- **Vercel serverless limits.** URL extraction needs `yt-dlp`/`ffmpeg` child processes, which are unavailable on Vercel, so links return a structured fallback to paste. OCR workers are skipped on Vercel; image uploads use the configured LLM vision fallback (or return a paste fallback without a key). The JSON cache and rate limiter are in-memory per function instance. The live URL has these limits; the local Node server supports the full pipeline.
- **Roadmap:** pilot with pediatric diabetes educators, allergy parent groups, and food banks; add more ingredients and regional prices; localize; per-member "may contain" strictness; measure time-to-answer and lower-risk swaps chosen.

**Foodie Decoder is decision support, not medical advice.** Always check the product label and follow your clinician's guidance.

## Hackathon

- **Event:** [HackTheCure 2026](https://hackthecure.devpost.com) · students aged 13–18 · teams up to 4
- **Track:** 5 — Nutrition & Food Security
- **Build window:** Dec 27, 2026 – Jan 2, 2027 (all work new; open-source libraries allowed)
- **Deadline:** Jan 3, 2027 00:00 EST = Jan 3, 2027 10:00 PKT
- **Submission:** public GitHub repo + YouTube demo video (≤ 3:00) + Devpost write-up
- **Repo:** <https://github.com/Rehan-nawroz/foodie-decoder>
- **Live demo:** <https://foodie-decoder.vercel.app>
- **Builder:** Alina Malik

> **Hackathon demo — do not enter your real personal or health information.** Use the demo household or made-up details. This project is a hackathon prototype and is not intended for real medical or dietary decisions.

## License

**Foodie Decoder** — Copyright (C) 2026 **Rehan Nawroz**.

This program is free software: you can redistribute it and/or modify it under the terms of the **GNU General Public License** as published by the Free Software Foundation, either **version 3 of the License, or (at your option) any later version** (GPL-3.0-or-later). It is distributed in the hope that it will be useful, but **without any warranty**, without even the implied warranty of merchantability or fitness for a particular purpose. See the [`LICENSE`](LICENSE) file for the full license text.

**Third-party notices:** USDA FoodData Central data is CC0 1.0; Open Food Facts data is ODbL; tesseract.js is Apache-2.0; yt-dlp is Unlicense; Inter is SIL OFL 1.1; React, Vite, Tailwind CSS, Hono, lucide-react, zod, and Vitest retain their respective licenses (MIT / ISC / Apache-2.0). Brand assets in `public/` and `assets/` are part of this project.

## Documentation

Deeper project documentation lives in `docs/` (publish this folder with the repository so the links work):

- [`docs/fact-check.md`](docs/fact-check.md) — verified claims and sources
- [`docs/architecture.md`](docs/architecture.md) — system design, API contract, caching, privacy
- [`docs/rules-engine.md`](docs/rules-engine.md) — statuses, thresholds, allergen mapping, test matrix
- [`docs/data-sources.md`](docs/data-sources.md) — endpoints, nutrient IDs, OFF fields, catalog, prices
- [`docs/design.md`](docs/design.md) — design system, 3D components, tutorial, QA checklist
- [`docs/demo-and-submission.md`](docs/demo-and-submission.md) — Devpost draft, 3:00 demo script, checklist
- [`docs/build-plan.md`](docs/build-plan.md) — phased plan and verification outcomes
- [`docs/brand/`](docs/brand/) — Bowl in Brackets logo kit (masters, exports, board, guidelines)
