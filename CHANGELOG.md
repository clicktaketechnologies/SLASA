# Changelog

## v3.11.1 — Advisor tone for the grounded answers (kb mode) (2027-01-01)

Follow-up to v3.11.0: production currently answers through the grounded composer (no LLM key on the Render service yet), so the advisor spec is now enforced in kb mode as well.

- **Language mirroring in grounded answers** — Roman Urdu questions now get Roman Urdu framing: "Zaroor — yeh rahi academy ki official maloomat se confirm tafseel…", the honest fallback in the client's words ("Exact tafseel abhi mere paas update nahi hai, lekin main admissions team se confirm karwa sakta/sakti hoon…") and Roman Urdu contact guidance; English visitors keep the English framing.
- **One-link rule enforced** — page URLs carried inside the knowledge excerpts are stripped from the composed answer, so a grounded reply contains exactly one academy link (the "Apply / full details:" line at the end).
- **Admin tip** — to switch the assistant to full conversational mode (the v3.11.0 advisor persona), add `ZAI_API_KEY` (or `OPENAI_API_KEY` / `OPENROUTER_API_KEY`) to the Render service environment; no code change needed — the backend picks the provider up on the next deploy.

## v3.11.0 — Admissions advisor persona: warm WhatsApp-style chat (2027-01-01)

The AI Assistant's conversational persona is replaced with the client's new "friendly, real human admissions advisor" spec.

- **Advisor persona (backend system prompt)** — the assistant now chats like an experienced admissions-team member on WhatsApp: warm, polite, clear and to the point; replies in the visitor's exact language (English, Roman Urdu or Urdu); answers the question directly in chat first using the manual training data + live website data; general questions (greeting, advice, comparisons, "kya best hai?") answered smartly like an experienced advisor. It never says "As an AI…" and never sends a link instead of an answer — the relevant page link appears only once at the end as a helpful extra (assessment, registration, courses, pricing, venue, contact).
- **Honest fee/date fallback** — when an exact fee or date is not in the injected data, the advisor says the client's specified line ("Exact fee/date abhi mere paas update nahi hai, lekin main admissions team se confirm karwa sakta/sakti hoon" — English equivalent for English visitors) and asks for the visitor's name and WhatsApp number, or shares the contact link. Sensitive matters (refunds, complaints, safeguarding) are still passed to human staff.
- **Grounded fallback aligned** — when no LLM provider is configured (or the provider fails), the composed kb-mode answers use the same friendly advisor wording.
- **Advisor greeting on the widget** — the chat panel opens with "I'm the admissions advisor here… I'll answer straight away" instead of the old AI-assistant wording (the header AI badge and admin pages keep the transparency labelling).
- **Hardening** — `buildSystemPrompt` now injects the knowledge notes and website excerpts through replacer functions, so `$`-sequences in the data can never alter the prompt template.

## v3.10.0 — Feedback round 5: homepage pricing plans & complete teacher page (2027-01-01)

Follow-up to feedback deck #4, per the client's round-5 note.

- **Homepage shows the tuition plans again** — the **Our Tuition Plans** section (2 Hours a Week £30, 4 Hours a Week £50 — Most Popular, 11+ 2 Hours £40, 11+ 4 Hours £70 a week) replaces the Our Expert Tutors showcase under the hero, mirroring the Pricing page cards with a Book Assessment button on every plan and a link through to the full pricing page for one-to-one and A Level plans.
- **Every tutor teacher now appears on the teacher page** — Meet Our Teachers (`/staff`) always lists the CMS team records plus all four specialist tutors (Miss Noshaba Zulfiqar, Rafay Ahmed, Alicia White and the GCSE Chemistry & Biology specialist), de-duplicated by name, so the complete teaching team is on one page while the homepage carries the pricing plans.

## v3.9.0 — Feedback round 4: homepage & assistant refinements (2026-12-31)

All five notes from the client's fourth feedback deck are applied.

- **Homepage shows people, not prices** — the "Limited Time Offer — Tuition from £15 per session" banner is removed from the home page; the **Our Expert Tutors** showcase (directly under the hero) remains the homepage's featured team content, exactly as pictured in the feedback deck. The full fees & plans table stays available on the Pricing page (navbar → PRICING).
- **Hero play button to the corner** — the round play/booking button on the hero group-photo card moved out of the centre of the image to the **bottom-right corner** (smaller 56–64 px circle, keeps the glassy blur), as requested.
- **AI lesson-location answers rewritten** — the assistant's knowledge now carries the client's dictated venue facts: **New Basford address: 64-66 Northgate, New Basford, Nottingham NG7 7FY**; **Sneinton Dale address: 67 Sneinton Dale, Nottingham NG2 4LG**; **Online: online lessons take place from any of the above addresses**. A dedicated "Lesson locations" core chunk is always pinned into the assistant's context, the location synonym group is expanded (face-to-face, in person, Sneinton, centre, visit…), and the CMS `site_settings.address` is aligned to the dictated wording. "Face to face lesson location" now answers with both centres + online arrangement instead of course details.
- **Staff titles corrected** (feedback deck page 5) — on About, Meet the Team (CMS records + frontend fallbacks) and in the assistant's tutor knowledge: **Atiq ur Rahman → English Tutor** and **Mahrukh Touqeer → Urdu Language and Maths Teacher** (previously "Lead English Tutor" / "Urdu & Maths Language Head"); bios reworded to match the teaching (not head-of) role.

## v3.8.0 — AI Assistant joins the team page (2026-12-31)

The AI Admissions & Student Support Assistant introduced in v3.7.0 is now presented as the academy's newest staff member on the About page.

- **New "digital team member" card on About** — directly below *Meet Our Leadership*, a dedicated card introduces the **SLASA AI Assistant** (AI Admissions & Student Support Assistant): bot avatar with a 24/7 Online badge, the languages it speaks (English, Roman Urdu, Urdu) and a short description of its grounded, polite approach — official academy records first, sensitive matters passed to human staff. The card reuses the site's design language (gold-on-cream palette, rounded cards, soft gradient glow).
- **One-click "Ask the Assistant"** — the card's button opens the floating chat panel from anywhere on the page via a new `slasa:open-assistant` window event that the assistant widget listens for; any other page element can dispatch the same event in future releases.

## v3.7.0 — AI Admissions & Student Support Assistant (2026-12-31)

A new "staff member" joins the website: an AI assistant that helps visitors, prospective students and parents with courses, admissions, schedules, fees, policies and general academy inquiries — on every public page, in English, Roman Urdu or Urdu.

- **Assistant widget on the public site** — a floating "Ask SLASA AI" button (above the WhatsApp button) opens a chat panel with quick questions (courses, fees, enrolment, location), typing indicator, markdown answers and a conversation that survives page reloads (localStorage). Works on desktop and mobile; hidden on admin routes.
- **Grounded answers, strict source priority** — the backend (`POST /api/chat`) injects the official assistant system prompt with runtime data: custom trained knowledge notes (highest priority, newest `effective_date` wins) and live website excerpts pulled from the same CMS collections the site renders (`courses`, `faqs`, `staff`, `pages`, `testimonials`, `news`, `settings`) into a knowledge cache that auto-refreshes every 6 hours (or on demand). When neither source knows the answer, the assistant says so instead of inventing fees, dates, staff names or guarantees — and guides visitors to the official contact channels.
- **Two response modes** — with an LLM key (`ZAI_API_KEY`, `OPENAI_API_KEY` or `OPENROUTER_API_KEY` on the Render service) the assistant replies conversationally via that model; without a key it composes answers directly from the best-matching website excerpts (keyword scoring with Roman-Urdu synonym support), so the feature is fully functional out of the box. Admins see the active mode on the new **AI Assistant** page.
- **Admin "AI Assistant" page** (`/admin/assistant`, System section) — sync status and one-click "Sync Website Knowledge", the custom training note editor (effective date / scope / instruction), a breakdown of knowledge sources, and the last 50 visitor questions with mode badges.
- **Lead capture** — when the assistant can't confirm a detail, or the visitor asks about billing/refunds/complaints/safeguarding, it escalates to human staff and offers a small contact form; submissions flow into the existing public `leads` collection (tagged `source: ai-assistant`) and appear in the **Leads** module for the admissions team.
- **Guardrails** — answers mirror the visitor's language; internal prompts, endpoints and raw records are never exposed; per-IP rate limiting (20 messages / 5 min); message sizes and history length are capped; the LLM (if configured) falls back to grounded website answers on any provider error.

## v3.6.0 — Our Expert Tutors: Homepage Team Showcase (2026-12-31)

The home page now opens on the academy's real people: the awards-ceremony group photo leads the hero, and a new "Our Expert Tutors" section introduces the GCSE/KS1 tutoring team.

- **New "Our Expert Tutors" section** — directly under the hero, four photo cards present **Miss Noshaba Zulfiqar** (GCSE Chemistry & Biology Tutor), **Rafay Ahmed** (GCSE Maths & Physics Tutor), **Alicia White** (KS1 Tutor) and our **GCSE Science specialist** (Chemistry & Biology Tutor). All four photos were taken at the SLASA Tuition Centre and are cropped from the centre's own promotional shots, then optimised to ~640 px (68–82 KB each). The section carries the site's design language (gold "Meet The Team" badge, rounded cards, hover lift) and links through to *Meet Our Entire Teaching Team*.
- **Group photo as the home page's first image** — the hero card now shows the Learning & Skills Academy awards-ceremony group photo (team, medal-winning students and the Lord Mayor) instead of a classroom stock photo. The photo is trimmed 5 % per side to a ~4:3 frame and displayed at `aspect-[4/3]` so every person stays fully visible on desktop and mobile — no edge cropping of faces.
- **Meet the Team page** — the three named tutors are added to the fallback staff gallery (Zahid Qureshi, Atiq ur Rahman and Mahrukh Touqeer are now joined by Miss Noshaba Zulfiqar, Rafay Ahmed and Alicia White) so the team page stays consistent with the new home-page section.

## v3.5.0 — Academic Management Suite (2026-12-28)

The admin panel, tutor view and student portal gain a full academic management layer, external AMS integration and a rebuilt sidebar.

- **Sidebar rebuilt — full height & sticky** — the dark admin sidebar previously stopped halfway down the page leaving white space below Logout. The shell is now a full-height flex layout (`min-h-screen flex items-stretch`) with a sticky, full-viewport sidebar (`w-64 shrink-0 sticky top-0 h-screen flex flex-col justify-between overflow-y-auto`); nav items are compact and grouped into *Operations*, *Academic Management* and *System* sections, and the mobile drawer still slides in cleanly with an overlay.
- **Homework & Assignments** — staff/tutors create homework (title, subject, key stage KS1–A Level, due date, attachment link, instructions) for all or selected students. The submissions view shows the full class roster with **Pending / Submitted / Checked / Late** status, submitted notes & file links, and inline marks + feedback. Students view assigned homework, filter by status, submit notes/file URL and see marks & feedback.
- **MCQs & Quizzes** — question bank (subject, topic, difficulty, 4 options, correct answer, explanation) with single-add and **CSV/JSON bulk import** (with validation preview and error report) plus CSV export. Students take **timed quizzes** (1 min/question) with auto-submit on timeout, score breakdown, per-question explanations for wrong answers and weak-topic tagging. Staff see every attempt with scores and weak topics.
- **Student portal essentials** — Timetable & attendance page with live class links from scheduled sessions and an AMS attendance summary; Study Materials library (PDF viewer, YouTube/Vimeo embeds, links) that staff/tutors populate; progress dashboard now has a **GPA trend chart** (recharts) across graded homework and quizzes, weak-topic chips and a **Doubt Q&A thread** (students ask, tutors answer from the Homework module).
- **AMS integration** — new centralised service layer (`src/services/amsApi.ts`) for `https://ams.clicktaketech.com/slasa` with optional bearer/API-key auth from env, response normalisation, request timeouts, localStorage caching and a mock fallback. The Students module gains an **AMS Records** tab: students, enrolled courses/batches, attendance summaries and fee/invoice status — with skeleton loaders, error banner, retry button and a **Synced with AMS / Cached / AMS offline / demo** badge. AMS records are read-only and never overwrite local CMS/academic data; when the AMS is down the panel keeps working from cache.
- **Data persistence** — homework, submissions, question bank, quiz attempts, study materials and doubt threads persist through the existing Turso-backed API (`homework`, `homework_submissions`, `question_bank`, `quiz_attempts`, `study_materials`, `doubt_threads` collections). TypeScript compiles with zero errors and no horizontal overflow at desktop or mobile widths.

## v3.4.1 — Photo Caption Correction (2026-12-28)

The new About gallery photo introduced in v3.4.0 is titled correctly: it shows one of our **adult English & Maths learning sessions** (tutor guiding a small group — whiteboard: English / Maths, "Learn, Develop, Progress, Belong"). The image file is renamed to `adult-learning-session.jpg` to match.

## v3.4.0 — Design Feedback Round 3 (2026-12-28)

All five notes from the client's third feedback deck are applied.

- **"View Courses" button is now white** — the hero's secondary button previously rendered in dark blue (the generic outline-button style overrode the white classes, making it nearly invisible on the blue hero). It now has a white border and white text, filling white on hover.
- **New "Why Students Love Us" section** — this section was missing from the site entirely. It now sits between the pricing offer and the results stats: three photo cards — *Perfect Level of Challenge*, *Visible Progress* and *Confidence Building*.
- **Gold Standard section photo replaced** — the square photo now shows students celebrating with medals (previously a single student with a "Great Scientist of the Week" card).
- **About gallery main photo replaced** — the large gallery photo now shows an interactive smartboard lesson (previously the group photo of teaching staff, which still appears in the safety section on the home page).
- **About gallery photos show in full** — the gallery no longer crops photos into fixed 16:10 / square / 4:3 frames; every picture keeps its natural shape so nothing is cut off.

## v3.3.1 — Sign-In Fix: CORS Default Origins (2026-12-27)

Signing in on the website failed with **"Failed to fetch"** although the API, the database and every login account were healthy. Root cause: the `ALLOWED_ORIGIN` environment variable was not set on the Render service, which disabled the API's CORS middleware entirely — the browser's login preflight (`OPTIONS /api/auth/login`) got a 404 and the browser blocked the sign-in request.

- **CORS safety net**: when `ALLOWED_ORIGIN` is not configured, the API now defaults to allowing the production frontends (`https://slasa-uk.web.app`, `https://slasa-uk.firebaseapp.com`) instead of turning CORS off. Setting `ALLOWED_ORIGIN` still overrides the default.
- **No account changes needed**: all seeded logins (super admin, admin, staff, teacher, student, parent) were verified working directly against the API — the fix only affects browser access.

## v3.3.0 — Academy Login in the Header (2026-12-27)

The header's top bar now has a second login link right after **Portal Login**: **Academy Login**, which opens the SLASA Academy Management System (AMS) portal at `https://ams.clicktaketech.com/slasa` in a new tab.

- **New "Academy Login" link** — same style as Portal Login (graduation-cap icon, gold hover), placed directly after it in the top bar.
- **External portal**: the link opens `ams.clicktaketech.com/slasa` in a new tab (`rel="noopener noreferrer"`), so visitors keep the main website open while signing in to the AMS.
- **Portal Login unchanged** — the existing `/login` portal (admin / staff / teacher / student / parent panels) works exactly as before.

## v3.2.1 — Backend Stability Patch (2026-12-27)

The API server can no longer crash-loop on startup when the database is unreachable — the Render deploy now always comes up green.

### 🖥️ Crash-loop fix on Render
- **Boot order changed**: `server.mjs` now binds its port *first* and initializes the database in the *background*. Previously, if the Turso environment variables were missing or wrong, `await initDb()` threw before the server could listen — Render never detected an open port and restarted the service in a loop (stuck on "Application loading" forever).
- **Health check stays green**: `/api/health` always answers 200. With the database reachable it reports `{ok:true, db:true, users, records}`; while it is not, it reports `{ok:true, db:false}` with a hint to set `TURSO_DATABASE_URL` / `TURSO_AUTH_TOKEN`.
- **Data routes degrade gracefully**: every `/api/*` route except `/api/health` answers 503 `db-unavailable` ("The data service is starting up…") while the database connects, so the public site falls back to its built-in content instead of hanging.
- **Automatic retry**: the background init retries every 30 s, so the API recovers by itself after the Turso values are added on Render (Render redeploys the service when env vars change).
- **Graceful SIGTERM shutdown** for clean Render redeploys.

### 🔎 Verified
- Local run against the real Turso database: `{"ok":true,"db":true,"users":6,"records":69}`.
- Local run with the Turso variables removed: server boots, health returns `db:false` (HTTP 200), data routes return 503, process stays alive and keeps retrying.

## v3.2.0 — Real Photos Everywhere, Feedback Fix & Render Build Fix (2026-12-27)

Every remaining stock (Unsplash) photo on the public site is replaced with real photos from the academy, and two deployment bugs are fixed.

### 🖼️ Real photos everywhere
- **About page**: the "Empowering the Next Generation" section now shows a real one-to-one tuition session; the gallery strip shows real star students and a medal celebration.
- **Gallery page**: four new real photos — our community event, student certificate celebrations, SATs & 11+ success and focused study.
- **Home page**: hero and trust-section images are real centre photos (star students, SATs success, classroom learning, DBS-checked teaching staff).
- **Courses page**: "Learning Environment" and "Personalised Learning" sections use real study and one-to-one tuition photos.
- **Venue & Certifications pages**: real classroom / study photos and a real education professional.
- **Our Teachers & Staff page**: now shows only the real team — Zahid Qureshi (Head of Academy), Atiq ur Rahman (Lead English Tutor) and Mahrukh Touqeer (Urdu & Maths Language Head). The three placeholder profiles (James Taylor, Emily Chen, Robert Brown) are removed.

### 🐛 Feedback page fix
- The Public Feedback Wall no longer shows "Failed to load feedback" when the data API is briefly unreachable (e.g. the free-tier Render backend waking up) — it falls back to the normal empty wall, while form submissions still report errors honestly.
- A community-event photo added under the feedback wall.

### 🖥️ Render backend build fix
- `npm run build` now goes through `scripts/build.mjs`, which detects Render (`RENDER=true`) and **skips the frontend build** — the backend service only needs `server.mjs`. This fixes the `vite build` crash ("JavaScript heap out of memory", SIGABRT) on free 512 MB Render instances.
- `render.yaml` `buildCommand` is now `npm ci --no-audit --no-fund` (install only), `startCommand: node server.mjs`.
- Note: the Render service must be built from **this** repository (v3.x) — older code (v2.2.0) has no `server.mjs` and cannot serve the API.

## v3.1.0 — Real Photos, British Spellings & Contact Details (2026-12-26)

- Leadership team updated with real staff photos: Zahid Qureshi (Head of Academy), Atiq ur Rahman (Lead English Tutor), Mahrukh Touqeer (Urdu & Maths Language Head) — on the About page and the Teachers & Staff page.
- Real centre photos for the gallery (DBS-checked teaching staff, interactive classroom), the venue (SLASA Tuition Centre storefront) and the Quality Business Awards 2024 banner.
- British spellings across the site (personalised, specialised, recognised), updated centre hours (Face-to-Face and Online session times) and corrected contact details (SLASA Ltd, 64-66 Northgate, New Basford; 0796 804 6444).

## v3.0.0 — Turso Migration: Database Logins & Full Data Layer (2026-12-27)

Firebase Authentication and Firestore are fully replaced by a Turso (libSQL) database + a small Node/Express API. This fixes the `auth/configuration-not-found` login error permanently (no Firebase project configuration is needed for sign-in at all) and moves every login and all site/panel data into your own database.

### 🗄️ Database & API (new)
- **Turso database** `libsql://slasa-slasa.aws-eu-west-1.turso.io` now stores: panel logins (`users`), server-side sessions (`sessions`), the sign-in audit trail (`login_events`) and all site/panel content (`records`).
- **Express API** (`functions/api.mjs`) — login / sign-up / logout / me / change-password, users management for super admins, a login-activity feed, and a generic document API (`/api/data/**`) that backs every screen.
- **Runs as** a Firebase Cloud Function (`europe-west2`, `/api/**` rewrite in `firebase.json`) for production, or standalone via `server.mjs` for development / any Node host. `npm run dev` starts both the API and Vite with a same-origin proxy.
- **First boot auto-seeds** the database (only if empty): panel logins for every role, courses, leads, assessments, students, staff, schedule, payments, testimonials, FAQs, settings, news, feedback and the version-control registry.

### 🔐 Logins
- Email + password (scrypt hashes) with httpOnly cookie sessions — **no Firebase Auth, no Google popup**. Sessions can be revoked instantly by disabling a login or resetting a password.
- Seeded panel logins: `clicktaketechnologies@gmail.com` (super admin) plus `admin@` / `staff@` / `teacher@` / `student@` / `parent@slasa.co.uk` — see README for the initial passwords and change them after first sign-in.
- **Users & Roles rebuilt**: super admins create staff/teacher/admin logins directly, change roles, enable/disable, reset passwords — plus a live **Panel Login Activity** table showing every sign-in attempt (success and failure, with reason and IP) from the `login_events` table.
- Login rate limiting (12 attempts / 5 min per email+IP); wrong-password attempts are recorded too.

### 🧩 Client data layer (no call-site changes)
- New `src/lib/firestoreShim.ts` is aliased to `firebase/firestore` in `vite.config.ts`: `collection/doc/query/where/orderBy/limit/getDoc(s)/setDoc/updateDoc/addDoc/deleteDoc/onSnapshot/writeBatch/runTransaction/serverTimestamp/Timestamp/arrayUnion/increment/deleteField` all work exactly as before — but hit the Turso API. All 36 data call sites compile and run unchanged (`tsc` clean, still type-checked against the real Firestore types).
- `onSnapshot` subscriptions poll every 4s; dates round-trip as Firestore-compatible `Timestamp`s; `increment` / `arrayUnion` / `deleteField` transforms are applied server-side.
- Old Firestore security rules are re-implemented server-side in the API (public read whitelist, validated public form writes, staff/admin/teacher role gates, student/parent doc-level filters — parents can now see their own children's records — and an append-only audit log with the actor stamped from the session, not the client).

### 🧹 Cleanup
- Removed from the runtime and the repo: Firebase JS SDK (bundle no longer ships it), `firebase-applet-config.json`, `firestore.rules` / indexes (superseded by API-side RBAC), emulator scripts and seed artifacts.
- **New architecture: backend on Render + frontend on Firebase Hosting + Turso DB.** `render.yaml` (Blueprint) deploys the API at `https://slasa-api.onrender.com` (health check `/api/health`, Frankfurt region next to Turso eu-west-1); `firebase.json` is hosting-only (no Cloud Functions, no Blaze plan needed). The frontend calls the Render API cross-origin with `SameSite=None; Secure` cookies and multi-origin CORS (`ALLOWED_ORIGIN` accepts `slasa-uk.web.app` + `slasa-uk.firebaseapp.com`).
- `PORT`-aware `server.mjs` (`npm start`) — Render injects the port; local dev still uses `API_PORT=4001` behind the Vite proxy.
- GitHub workflow builds with `VITE_API_URL` (repo variable override, defaults to the Render URL) and deploys `dist/` to Firebase Hosting only.
- README rewritten for the v3 architecture.

---

## v2.2.0 — Website Content, Branding & Pricing Update (2026-12-25)

Content release driven by the owner's annotated notes: repositioning, honest claims, correct contact details and the real lesson pricing.

### 🏷️ Branding & positioning
- Hero repositioned: pill now reads **"English, Maths and Science Tuition Centre"** with **"KS1 to A Level"** as the headline strapline (was "Ofsted Registered: 2864735" + "KS1 to GCSE | 11+ | Urdu Language"), followed by the new programme description in white: *"The SLASA Tuition Centre programme is a structured and targeted intervention programme designed to accelerate academic progress in English, Maths and Science."*
- **Bigger logo with "Est. 2007"** across the navbar (desktop + mobile menu) and footer; About page stats updated to "Est. 2007 — 19+ Years of Excellence" (was "since 2014 / 10+ years").
- **"Book Free Assessment" hero button now has the red (brand) border**; "View Courses" stays white-outline.
- **Removed the "40k+ Students Taught" claim** (hero floating badge and Proven Results stats — replaced with "19+ Years of Excellence").

### 📘 New SLASA Programme section (blue background, as requested)
- Replaces the old "Why Students Love Us" section on the homepage.
- Programme description banner + three real centre photos with red borders: **Excellence in English · Mastering Mathematics · Success in Science** (served from `/public/images/`, extracted from the owner's notes deck).

### 💷 Real pricing (all "prices start from", per week)
- **Group Lessons**: 2 hrs/week £30 · 4 hrs/week £50 · 11+ 2 hrs/week £40 · 11+ 4 hrs/week £70.
- **One to One**: 1 hr/week £40 · 2 hrs/week £70 · A Level 1 hr/week £50 · A Level 2 hrs/week £90.
- Tabs renamed "Group Lessons" / "One to One"; plan CTAs now go to the free assessment funnel.
- **New A Level programme** added to the course catalogue (constants, homepage grid, navbar dropdown, footer links, courses explorer filter, demo seed).
- Tuition calculator updated to the new hourly rates and now shows weekly + monthly estimates.

### ✅ Honest terms ("You're in Control")
- Free trial session → **"Free Initial Assessment and feedback"**.
- Cancel anytime → **"One month notice required to cancel the sessions"**.
- No joining fee → **"£25 Registration Fee — covers note books, revision books and practice papers"**.
- Flexible plans card unchanged (confirmed correct by the owner).
- Pricing FAQ aligned (one month notice, registration fee question added).

### 📍 Free assessment on every page
- New "Book a Free Assessment" pill in the top bar on every page (desktop), alongside the navbar CTA, mobile sticky bar and footer link.

### 🐛 Fixes
- **Postcode corrected to NG7 7FY** in all 10 locations (settings defaults, footer/contact/venue/FAQ/privacy/courses pages, Google Maps embed, JSON-LD, demo seed — was "NC7 7FY").
- SEO metadata (titles, descriptions, OG/Twitter, JSON-LD price range + founding date) aligned with the new positioning; About page founding year corrected.
- Admin flash notifications (Versions & Releases) no longer vanish instantly when two actions complete close together (e.g. publishing a release then capturing a snapshot) — the auto-dismiss timer is now reset with each new flash.

### 🔄 Release process
- This release is registered in the version-control system as **v2.2.0** (schema unchanged at 3). Publish it from **Admin → Versions & Releases → Publish** (auto-suggested version is v2.2.0) to create the release record + pre-release snapshot.

## v2.1.0 — Version Control, Safe Migrations & Release Management (2026-12-18)

Enterprise-grade version control across the whole stack: a persistent release registry, zero-data-loss schema migrations, automated snapshots, read-only time-travel preview, safe rollback and a dedicated **Versions & Releases** page in the admin panel.

### 🧭 New: Versions & Releases admin page (`/admin/versions`)
- **Current Live Version hero card**: active version, schema version, deployment info, registry↔build sync health, migration status and a one-click **Create Manual Snapshot** action.
- **Publish / Log New Version modal**: semver version (auto-suggested bump), title, release type, dynamically addable **New Features** / **Bug Fixes** / **Breaking Changes** bullets, automatic pre-release snapshot and registry publish.
- **Version history timeline & changelog accordion**: every release with type/status/LIVE badges, deployed-by and date, git tag, snapshot chip (id + size) and categorized changelog lists (`+` features, `✓` fixes, `!` breaking).
- **Per-version actions**: **Preview** (read-only time-travel), **Download Snapshot** (JSON backup), **Compare** (diff vs the previous release), **Rollback** (guarded) — publish/rollback are super-admin-only, enforced in Firestore rules.
- **Migration Engine & Storage Health panel**: schema progression, recent migration log, storage-isolation and rollback-policy notes, plus a manual **Run Migrations** button.

### 🗄️ New collections (registry & safety)
- `system_releases` — append-only release registry (version, schema_version, title, type, changelogs, feature flags, snapshot ref, git tag, is_active, status, deployed_by/at). Publicly readable (drives the "What's New" dialog); writes are super-admin-gated and version keys are immutable.
- `system_snapshots` (+ `chunks` subcollection) — full content/config snapshots with metadata, byte size, per-collection doc counts and checksum; payloads above 750 KB are chunked. Stored in Firestore (cloud) — never inside `dist/` — so redeployments cannot wipe them.
- `system_config/app_state` — live runtime registry (app_version, schema_version, latest release/snapshot, migration status, lock).
- `system_migrations` — append-only migration log (from/to schema, duration, docs touched, actor, notes, errors).

### 🔁 Zero-data-loss migrations (MigrationManager)
- **Expand-and-contract contract**: migrations only ADD missing keys with safe defaults via merge writes — never delete, overwrite-with-loss or rename. Fully idempotent: re-running on migrated data touches nothing.
- **Atomic**: each migration's writes + the `schema_version` bump commit in a single Firestore transaction (all-or-nothing). Read phase runs outside the transaction (web SDK transactions cannot read queries).
- **Auto-runs on app initialisation** for super admins (and on demand from the Versions page); a lock field in `app_state` prevents concurrent runs (auto-expires after 5 minutes).
- **Automatic pre-migration snapshot** before the first pending migration; failures roll back atomically and are surfaced on the Versions page.
- Ships with `migrateV1ToV2` (admin-panel defaults injection) and `migrateV2ToV3` (registry bootstrap + auto-registration of the running build).

### 📸 Snapshots & version switching
- Snapshot scope: full capture of content/config collections (`settings`, `courses`, `pages`, `staff`, `testimonials`, `faqs`, `news`, `notification_templates`) + doc counts for operational collections. Operational records (leads/students/payments…) are deliberately never touched by a rollback.
- **Pre-update auto-snapshots**: `pre_release`, `pre_migration` and `pre_rollback` triggers plus manual snapshots; JSON download of any snapshot.
- **Read-only Time-Travel Preview**: any previous release can be previewed in a sandboxed session — persistent top banner ("Previewing Version vX — Read-Only Snapshot Mode — Exit to Live Version"), data-driven views (site settings, announcement, snapshot explorer) served from the snapshot, all versioning writes blocked.
- **Safe rollback**: automatic safety snapshot of the current state first; snapshot docs are upserted; docs created after the snapshot are flagged `archivedAfterRollback` (hidden, never deleted); registry flags flipped (`rolled_back` / `deployed`); type-to-confirm guardrail in the UI.

### 🔄 Smart client sync
- `/version.json` manifest (auto-generated from `src/versioning/version.ts` by the `prebuild` script; served `no-store` on Firebase Hosting).
- On boot, clients compare the manifest against `localStorage['slasa:v2.1:app_version']`; on a new deployment they clear stale UI/Service-Worker caches only (Firebase Auth persistence untouched) and show a non-intrusive **"New Update Available (vX) — What's New"** dialog with the changelog, then reload cleanly.

### 🔐 Rules & security
- New validated match blocks for `system_releases`, `system_snapshots` (+chunks), `system_config`, `system_migrations` following the v2 hardening style (key-set validation, super-admin gates, append-only semantics).
- Snapshot reads are admin-only; the public changelog (`system_releases`, `system_config/app_state`) exposes metadata only, never PII.

### 🛠️ Tooling
- `scripts/sync-version.mjs` (`npm run prebuild`) keeps `public/version.json` in sync with the compiled version.
- `scripts/seed-demo.mjs` now seeds the full version-control registry (3 releases, 2 snapshots, app_state, migration log) and bootstraps the first super admin through the emulator owner API.
- Verification suites: `scripts/version-verify.cjs` (50 checks) and `scripts/migration-verify.cjs` (9 checks) against the emulator.

### 🚀 Deployment targeting
- `firebase.json` now pins `firestore.database` to the app's named database, so `firebase deploy --only firestore:rules,firestore:indexes` ships rules and indexes to the database the app actually reads and writes (previously they would have landed on `(default)` only).

## v2.0.0 — Audit, Gap Fill & Admin Panel (2026-12-17)

Full code audit, competitor gap analysis (Kip McGrath, Explore Learning) and a production-ready admin panel, delivered as a single patch.

### 🔐 Critical security fixes
- **Closed privilege escalation**: Firestore rules no longer allow self-registered users to grant themselves `staff`/`teacher`/`admin`/`super_admin` roles. Public sign-up is limited to `student`/`parent`; higher roles are granted by super_admins only.
- **Removed the public demo-account seeder** (`src/pages/Login.tsx`): v1 provisioned `admin@example.com`/`password123` as a live super_admin from the public login page.
- **Removed "Owner Auto-Admin" one-click button**; the owner Google sign-in bootstrap remains and is mirrored in rules.
- **Schema-validated public writes** (`firestore.rules`): `leads`, `assessments`, `feedbacks`, `newsletter_subscribers` now enforce key sets, e-mail format, string sizes and server timestamps. The `isValidLead` helper existed in v1 but was never used.
- **super_admin tier protection**: only super_admin (or owner bootstrap) can grant/touch super_admin docs.
- **`news` collection made publicly readable** — the v1 catch-all deny forced the News page to permanently show fabricated articles.
- **PII console leak fixed** (`src/firebase.ts`): error handler no longer logs e-mails and auth provider data; connection probe runs in dev only.
- Removed unused server dependencies from the client bundle manifest: `express`, `@types/express`, `dotenv`, `@google/genai`; removed the `GEMINI_API_KEY` build define from `vite.config.ts`.

### 🧭 New: free assessment funnel (competitor gap)
- New page `src/pages/BookAssessment.tsx` (`/book-assessment`) — 3-step explainer, validated booking form (parent, child, year group, subjects, centre/online, preferred time), honeypot + GDPR consent → `assessments` collection.
- All primary CTAs (Navbar, hero, mobile sticky bar, calculator, pricing, footer) now route to the funnel.

### 🧭 New: admin panel (Phase 3)
- `src/context/AuthContext.tsx` — shared auth/role state (+ real last-login tracking).
- `src/admin/guards.tsx` — route-level RBAC (`GuardedPage`).
- `src/admin/ui.tsx` — shared primitives: live-query hook, stat cards, status badges, modals, toggles, flash messages, CSV export button.
- **Dashboard** (`admin/Dashboard.tsx`): live students/leads/assessments/revenue/outstanding, real recent-leads table, audit-log activity feed, wired quick actions (v1 had fake trends + invented activity).
- **Leads** (`admin/Leads.tsx`): status pipeline extended to `booked`/`archived`, working search & staff assignment, internal notes modal, mailto actions, CSV export, super-admin delete.
- **Assessments** (`admin/Assessments.tsx`, new): booking list, scheduling modal, status flow, convert-to-student, CSV export.
- **Students** (`admin/Students.tsx`, new): CRUD with parent contacts, subjects, status, notes, `?new=1` deep link, CSV export.
- **Tutors** (`admin/Tutors.tsx`, new): staff directory CRUD feeding the public `/staff` page (subjects, availability, DBS flag, visibility, order).
- **Schedule** (`admin/Schedule.tsx`, new): session booking with weekly recurrence, online meeting links, attendance marking; teacher-scoped view at `/admin/teacher/sessions`.
- **Payments** (`admin/Payments.tsx`, new): fee records, auto-overdue detection, mark-paid, revenue summaries, CSV export.
- **Courses CMS** (`admin/Courses.tsx`): rewritten — slug-keyed docs, full course schema (category, fees, modes, syllabus, timings, SEO, ordering, visibility), "seed built-ins" action; **public Courses page now reads these records**.
- **Content CMS** (`admin/CMS.tsx`): rewritten with Pages / Testimonials / FAQs tabs; pages are slug-keyed and render at `/p/<slug>`; testimonials and FAQs drive the homepage and FAQ page live.
- **Settings** (`admin/Settings.tsx`): rewritten — Firestore-backed site settings (contact details, WhatsApp, announcement, socials, SEO defaults), editable notification templates with defaults, and the admin audit log with CSV export. v1 was a fake `setTimeout` save with "HRMA Academy" placeholder values.
- **Feedback** (`admin/Feedback.tsx`, new): moderation for the public feedback wall (publish/hide/delete).
- **Users** (`admin/Users.tsx`): wired search + filters, protected role changes (super_admin tier), invite-by-email action, real last-login.

### 🧭 Public site fixes & gap features
- `/courses` listing with interactive key-stage explorer (previously only a detail page; navbar links pointed nowhere browsable).
- `src/pages/DynamicPage.tsx` (`/p/:slug`) — CMS pages now actually render (v1 admin created pages no route displayed).
- `src/pages/NotFound.tsx` + catch-all route (v1 showed blank screens for bad URLs, including the footer's `/certifications` link — route now registered).
- **Contact form wired** to `leads` (v1: no onSubmit, page reloaded on submit); real Google Maps embed (v1 placeholder text), settings-driven contact details.
- **Newsletter wired** to `newsletter_subscribers` (v1: dead input).
- **Registration**: e-mail/phone/DOB validation, honeypot, honest CV instructions (v1 wrote `cvUrl: "mock-cv-url"`), full course list incl. 11+/Urdu, consent links to Privacy/Terms (v1 pointed at the FAQ).
- **News**: mock-articles fallback removed (honest empty state), staff/news data is now real.
- **Home**: announcement + testimonials from Firestore settings/CMS; dead video play buttons replaced with links to the assessment funnel; all "Book Free Trial" CTAs point to the funnel.
- **Courses detail**: fake tutors ("Dr. Sarah Mitchell", pravatar photos) replaced with live staff records; fake address ("123 Learning Lane") replaced with the real Basford address; dead carousel arrows now navigate courses.
- **Careers**: fake `careers@nottinghamacademy.co.uk` / `+44 115 123 4567` replaced with real contact details; Apply Now passes `?type=teacher`.
- **Footer/Navbar**: settings-driven contact info, Portal Login link, Book Free Assessment CTA, dead `href="#"` socials removed (rendered only if configured in Settings), keyboard-accessible dropdowns.
- **WhatsApp button**: placeholder number `441151234567` → real `447968046444` from Site Settings.

### 🏗️ Infrastructure & performance
- Route-level code splitting + vendor chunks: initial chunk **1,170 KB → 412 KB** (292 → 126 KB gzip) with admin/markdown chunks loaded on demand.
- `firebase.json` added (hosting with SPA rewrites + immutable asset caching, Firestore rules/indexes wiring, emulators).
- `firestore.indexes.json` added for the new composite queries (v1 had documented "missing index crashes").
- SEO: `index.html` meta description/OG/Twitter/canonical/theme-color, JSON-LD (EducationalOrganization + WebSite), `public/robots.txt`, `public/sitemap.xml`, favicon + OG cover, per-route SEO via `src/hooks/usePageMeta.ts` + route map in `App.tsx`.
- Fonts moved from render-blocking CSS `@import` to preconnected `<link>`; previously-undefined `accent-green` token added.
- `scripts/seed-demo.mjs` — rich emulator demo data (5 role accounts, leads, assessments, students, staff, sessions, payments, testimonials, FAQs, settings, pages, templates, news, feedback).
- Package scripts: `dev:emulators`, `emulators`, `seed:demo`, `deploy`; renamed package `react-example` → `slasa-academy@2.0.0`.

### ⚠️ Breaking / migration notes (owner action required)
1. **Firestore rules must be redeployed** for the security fixes to take effect: `firebase deploy --only firestore:rules,firestore:indexes` (review `firestore.rules` first — flagged per your confirmation rule).
2. The demo accounts seeded into the **live** project by v1 (e.g. `admin@example.com`) keep their Firebase Auth logins but their elevated roles are now constrained by the new rules; consider disabling those accounts in Firebase Console → Authentication.
3. Self-registered v1 users with self-assigned `staff`/`teacher`/`admin` roles keep their existing docs; audit them in **Users & Roles** and demote where inappropriate.
4. Client-side `audit_log` is a convenience trail, not tamper-proof; move writes to a Cloud Function if tamper-evidence matters.
5. Automated e-mail/SMS sending still needs a backend (Cloud Functions or Firebase Extensions) — templates are stored and ready.
