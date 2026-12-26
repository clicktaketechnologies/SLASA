# Slasa Academy 🎓

Slasa Academy is a premium education and tuition centre based in Nottingham, providing learning support for pupils across Key Stage 1 (KS1), Key Stage 2 (KS2), Key Stage 3 (KS3), GCSE, and specialized courses such as 11+ exam preparation and Urdu language studies.

This repository houses the full-stack web application of Slasa Academy, built using React, TypeScript and Tailwind CSS — with **all logins and data stored in a Turso (libSQL/SQLite) database** and served by a small Node API. **v3 removed Firebase Auth + Firestore entirely**: the sign-in, every panel user, the audit trail and all site content now live in your Turso database. The **frontend is hosted on Firebase Hosting**, the **backend runs on Render** (`slasa-api`), and Firebase is used only for the static site.

---

## 🚀 Key Features

### 🌟 Public Website
*   **Free Assessment Funnel**: `/book-assessment` — a Kip McGrath-style booking page (child details, subjects, centre/online preference, preferred time) writing straight into the `assessments` collection with honeypot + validation.
*   **Interactive Course Explorer**: `/courses` with key-stage filter, reading live records from the Courses CMS, with the built-in programmes as fallback.
*   **CMS-Driven Content**: dynamic pages (`/p/<slug>`), testimonials and FAQs are editable from the admin panel and render live on the public site.
*   **Wired Forms**: contact + registration → `leads`; newsletter → `newsletter_subscribers`; parent feedback → `feedbacks` — all validated server-side.
*   **SEO Foundation**: per-route titles/descriptions, Open Graph, JSON-LD (EducationalOrganization), sitemap.xml, robots.txt, favicon, canonical URLs, lazy-loaded routes and vendor chunking.
*   **Interactive Tuition Calculator**, **Tutors & Staff Gallery** (DB-backed), **Student Gallery**, **GCSE Retakes Portal**, **WhatsApp integration**, **Venue Finder** and **News**.
*   **Version Control & Release Management**: every deployment is logged in an append-only `system_releases` registry with its changelog and a pre-release data snapshot; schema changes ship as atomic, expand-and-contract migrations; visitors get a "What's New" dialog when a new version lands.

### 🔐 Role-Based Portals (RBAC)
*   **Admin Panel** (`/admin`, sign-in required):
    *   **Dashboard**: live students / leads / pending assessments / monthly revenue / outstanding fees.
    *   **Leads**: full pipeline `new → contacted → booked → enrolled → lost / archived`, search, assignment, internal notes, CSV export.
    *   **Assessments**: bookings, scheduling, status flow, one-click convert-to-student, CSV export.
    *   **Students / Tutors & Staff / Schedule / Payments / Courses CMS / Content CMS / Feedback moderation / Settings / Versions & Releases**.
    *   **Users & Roles**: every panel login is a row in the database — create staff/teacher/admin logins directly, change roles, disable or delete them, reset passwords, and see the live **Panel Login Activity** feed (every sign-in attempt, success or failure).
*   **Teacher Portal**: lessons, own sessions, students.
*   **Student Portal** and **Parent Portal**: lessons, submissions, feedback.

---

## 🗝️ Panel Logins (stored in the database)

All accounts below are seeded into the Turso `users` table on first boot and are real database logins (email + scrypt password hash).

| Role | Email | Initial password |
|---|---|---|
| super_admin (owner) | `clicktaketechnologies@gmail.com` | `SlasaAdmin#2026` |
| admin | `admin@slasa.co.uk` | `SlasaPanel#2026` |
| staff | `staff@slasa.co.uk` | `SlasaPanel#2026` |
| teacher | `teacher@slasa.co.uk` | `SlasaPanel#2026` |
| student | `student@slasa.co.uk` | `SlasaPanel#2026` |
| parent | `parent@slasa.co.uk` | `SlasaPanel#2026` |

⚠️ **Change the owner password after your first sign-in** (any signed-in user can change their own via the API; a super admin can reset anyone's from **Users & Roles → key icon**). Passwords are stored as scrypt hashes — never in plain text.

Public sign-up (`/login` → Sign Up) still creates `student`/`parent` accounts only. Staff, teacher and admin logins are provisioned by a super admin in **Users & Roles → New panel login**.

---

## 🗄️ Architecture (v3 — Turso + Render)

```
Browser (React SPA — Firebase Hosting)
   │  https://slasa-api.onrender.com/api/**
   │  (cross-origin, SameSite=None; Secure session cookie + CORS)
   ▼
Node/Express API — Render (server.mjs + render.yaml)
   │
   ▼
Turso DB  libsql://slasa-slasa.aws-eu-west-1.turso.io
   ├── users            panel logins (email, scrypt hash, role, status)
   ├── sessions        httpOnly-cookie sessions (revoke instantly)
   ├── login_events    every sign-in attempt (success + failure, IP, agent)
   └── records         all site/panel data as documents (courses, leads, …)
```

*   **Frontend → Firebase Hosting** (project `slasa-uk`, static `dist/`). **Backend → Render** (Blueprint `render.yaml`, service `slasa-api`, Frankfurt region next to the Turso EU database). **Database → Turso** (all logins + all data).
*   The client's Firestore calls are served by a drop-in compatibility layer (`src/lib/firestoreShim.ts`, aliased from `firebase/firestore` in `vite.config.ts`) that talks to the API — all 36 data call sites work unchanged.
*   The API re-implements the old Firestore security rules server-side (`canRead` / `canWrite` in `functions/api.mjs`): public reads for pages/courses/news/etc., validated public form writes, staff/admin/teacher role gates, student/parent doc-level filters, append-only audit log.
*   `onSnapshot` subscriptions are served by a 4-second poll — no Firebase SDK ships in the bundle anymore.

---

## ⚙️ Setup and Installation

```bash
npm install                  # root deps (incl. express + @libsql/client for the API)
cp .env.example .env         # fill in TURSO_DATABASE_URL, TURSO_AUTH_TOKEN, SESSION_SECRET
```

Get the Turso values from https://console.turso.app → your database (the URL is shown on the DB page; the token via *Show token*). `SESSION_SECRET` can be any long random string (`openssl rand -hex 32`).

```bash
npm run dev      # API on :4001 + Vite on :3000 (with /api proxy) — one command
npm run lint     # TypeScript check
npm run build    # production build to dist/
```

On first boot the API creates the tables and, if the database is empty, seeds the panel logins above plus demo content (courses, leads, students, schedule, payments, news, FAQs, testimonials, settings, version registry). It never overwrites existing data.

---

## 🌍 Production Deployment

**Frontend → Firebase Hosting, Backend → Render, DB → Turso.**

### 1. Backend — Render (once)

1.  Push this repo to GitHub (`main`).
2.  Render dashboard → **New → Blueprint** → pick this repo. `render.yaml` defines everything: service name `slasa-api` (→ https://slasa-api.onrender.com), `npm ci` build, `npm start`, health check `/api/health`.
3.  When prompted, enter the two Turso values (`TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`). `SESSION_SECRET` is generated by Render; `ALLOWED_ORIGIN` (CORS for the two Firebase origins) is already set in the blueprint.
4.  Apply — first boot creates the tables and seeds the panel logins if the database is empty.

> The free plan sleeps after ~15 min idle, so the first login after a pause can take ~30 s. For instant responses use the Starter plan (~$7/month).

### 2. Frontend — Firebase Hosting (`slasa-uk` → https://slasa-uk.web.app)

**Option A — CLI**
```bash
firebase login               # once, with the account that owns slasa-uk
npm run deploy               # vite build + firebase deploy --only hosting
```

**Option B — GitHub Actions, push-to-deploy (recommended)**

1.  **One-time secret**: Firebase console → Project settings → Service accounts → *Generate new private key* (project `slasa-uk`). GitHub repo → Settings → Secrets → Actions → `FIREBASE_SERVICE_ACCOUNT` = the whole JSON.
2.  *(Optional)* repo **variable** `VITE_API_URL` if your Render URL differs from `https://slasa-api.onrender.com` (the default baked into `src/lib/api.ts`).
3.  Push to `main` — the workflow builds (talking to the Render API), type-checks and deploys the hosting site (deploys are skipped gracefully while `FIREBASE_SERVICE_ACCOUNT` is unset).

**Custom domain**: Firebase console → Hosting → Add custom domain (e.g. `slasa.co.uk`) — then add the new origin to `ALLOWED_ORIGIN` on Render.

> Rotating the Turso token? Update the `.env` files and the Render environment variables, then `turso db tokens invalidate <id>` from the Turso CLI.

---

## 📦 Directory Structure

```bash
├── .github/workflows/          # CI/CD: build + deploy hosting on push
├── .firebaserc                 # Firebase project (slasa-uk)
├── firebase.json               # Firebase Hosting config (SPA fallback, cache headers)
├── render.yaml                  # Render Blueprint — backend service slasa-api
├── server.mjs                  # Standalone API server (Render / local: npm start)
├── functions/
│   ├── api.mjs                 # Express app: auth + RBAC + generic data API
│   ├── seed.mjs                # Turso schema + first-boot seed
│   └── index.mjs               # OPTIONAL Cloud Function wrapper (not used in prod)
├── scripts/dev.mjs             # npm run dev — API + Vite together
├── public/                     # robots.txt, sitemap.xml, favicon, og-cover, version.json
└── src/
    ├── admin/                  # Admin panel (RBAC pages + shared UI)
    ├── components/             # Navbar, Footer, TuitionCalculator…
    ├── context/AuthContext.tsx # Session auth + role state
    ├── lib/firestoreShim.ts    # Firestore-compat client over /api/data (the swap)
    ├── lib/api.ts              # Fetch client — Render API in production
    ├── versioning/             # MigrationManager, snapshots, preview, client sync
    ├── firebase.ts             # db token + auth singleton (portal compat)
    └── App.tsx                 # Router, lazy loading, SEO map, guards
```

---

## 🔒 Security Notes

1.  **No client-side secrets.** The Turso token and session secret only exist in `.env` files / Render environment variables on the server; the browser bundle carries no credentials.
2.  **Passwords**: scrypt with per-user salt, constant-time comparison. Changing or resetting a password revokes all other sessions immediately.
3.  **Sessions**: opaque 128-bit tokens in `httpOnly` cookies (7-day sliding expiry), stored server-side — disabling a login kills it everywhere at once.
4.  **RBAC enforced server-side** in `functions/api.mjs` (public reads whitelisted; public form writes schema-validated with server-side `createdAt`; staff/admin/teacher gates; student/parent doc-level filters; append-only audit log with server-stamped actor).
5.  **Public sign-up can only create `student`/`parent`** — role escalation happens solely via a super admin, and the last super admin cannot be demoted or deleted.
6.  **Login rate limiting** on the API (12 attempts / 5 min per email+IP) plus a full `login_events` audit trail.
7.  Audit entries are attributed server-side from the session — the client cannot forge the actor.

---

## 📄 License

This project is licensed under the MIT License.
