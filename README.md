# Slasa Academy 🎓

Slasa Academy is a premium education and tuition centre based in Nottingham, providing learning support for pupils across Key Stage 1 (KS1), Key Stage 2 (KS2), Key Stage 3 (KS3), GCSE, and specialized courses such as 11+ exam preparation and Urdu language studies.

This repository houses the full-stack web application of Slasa Academy, built using React, TypeScript, Tailwind CSS, and integrated with Google Firebase (Authentication & Firestore) to support real-time data flow, lead registration, a free-assessment funnel, and role-based portals.

---

## 🚀 Key Features

### 🌟 Public Website
*   **Free Assessment Funnel**: `/book-assessment` — a Kip McGrath-style booking page (child details, subjects, centre/online preference, preferred time) writing straight into the `assessments` collection with honeypot + validation.
*   **Interactive Course Explorer**: `/courses` now has a key-stage filter and reads live records from the Courses CMS, with the built-in seven programmes as fallback.
*   **CMS-Driven Content**: dynamic pages (`/p/<slug>`), testimonials and FAQs are editable from the admin panel and render live on the public site.
*   **Wired Forms**: contact form → `leads`; newsletter → `newsletter_subscribers`; both with validation, honeypot and GDPR consent.
*   **SEO Foundation**: per-route titles/descriptions, Open Graph, JSON-LD (EducationalOrganization), sitemap.xml, robots.txt, favicon, canonical URLs, lazy-loaded routes and vendor chunking (initial JS cut from ~1.17 MB to ~0.41 MB + shared vendors).
*   **Interactive Tuition Calculator**, **Tutors & Staff Gallery** (Firestore-backed), **Student Gallery**, **GCSE Retakes Portal**, **WhatsApp integration** (number now comes from Site Settings), **Venue Finder** and **News**.
*   **Version Control & Release Management** (v2.1): every deployment is logged in an append-only `system_releases` registry with its changelog and a pre-release data snapshot; schema changes ship as atomic, idempotent, expand-and-contract migrations; visitors get a "What's New" dialog when a new version lands. See `CHANGELOG.md` v2.1.0 and `scripts/sync-version.mjs`.

### 🔐 Role-Based Portals (RBAC)
*   **Admin Panel** (`/admin`, sign-in required):
    *   **Dashboard**: live students / leads / pending assessments / monthly revenue / outstanding fees + real audit-log activity feed.
    *   **Leads**: full pipeline `new → contacted → booked → enrolled → lost / archived`, search, staff assignment, internal notes, CSV export.
    *   **Assessments**: free-assessment bookings, scheduling, status flow, one-click convert-to-student, CSV export.
    *   **Students**: CRUD profiles, parent contacts, subjects, status, notes, CSV export.
    *   **Tutors & Staff**: staff directory CRUD (powers the public `/staff` page) with subjects, availability, DBS flag, visibility.
    *   **Schedule**: session booking with weekly recurrence, online meeting links, attendance marking (present/absent/late/excused), teacher scope.
    *   **Payments**: fee records with paid/pending/overdue (auto-overdue), revenue tiles, mark-paid, CSV export.
    *   **Courses CMS**, **Content CMS** (pages / testimonials / FAQs), **Feedback moderation**, **Users & Roles**, **Settings** (site details, announcement, socials, SEO, notification templates, audit log).
    *   **Versions & Releases** (v2.1): release registry & changelog timeline, publish new versions with pre-release snapshots, compare/diff between versions, read-only time-travel preview of any previous release, JSON snapshot downloads, guarded safe rollback and the atomic schema migration engine. Publishing/rollback are super-admin-only.
*   **Teacher Portal**: lessons, own sessions, students.
*   **Student Portal** and **Parent Portal**: lessons, submissions, feedback.

---

## 🗝️ Admin Portal Access

Navigate to **`/login`** on the deployed site.

*   **Owner (super_admin)**: sign in with the Google account `clicktaketechnologies@gmail.com` — it bootstraps itself as `super_admin` on first sign-in (mirrored in Firestore rules).
*   **Everyone else**: public sign-up creates `student`/`parent` accounts only. Staff, teacher and admin roles are granted by a super_admin in **Users & Roles**.
*   ⚠️ **The public demo-account seeder from v1 has been removed.** Anyone could previously click a button and provision `admin@example.com / password123` as a live super_admin — see the security notes below.

### Local demo (safe — Firebase Emulator Suite)
```bash
npm run emulators      # auth :9099, firestore :8080
npm run seed:demo      # seeds demo users, leads, students, payments…
npm run dev:emulators  # app on :3000 connected to the emulators
```
Demo logins (emulator only): `admin@example.com`, `staff@example.com`, `teacher@example.com`, `student@example.com`, `parent@example.com` — password `password123`.

---

## 🔒 Security Notes (v2 hardening — please review before deploying rules)

1.  **Self-service privilege escalation closed**: v1 Firestore rules let any authenticated user create their own profile with `role: "super_admin"`. Now public sign-up may only create `student`/`parent`.
2.  **Demo super-admin seeder removed** from the login page (it wrote to the live database).
3.  **Public writes are schema-validated** in `firestore.rules`: `leads`, `assessments`, `feedbacks` and `newsletter_subscribers` enforce required keys, allowed keys, e-mail format, field sizes and server-side `createdAt`.
4.  **super_admin tier is protected**: only super_admins (or the owner bootstrap e-mail) can grant or modify the role.
5.  **`news` is now publicly readable** (the v1 catch-all denied it, which forced the mock-articles fallback on the News page).
6.  **Console PII leak fixed**: `handleFirestoreError` no longer dumps e-mails/provider data to the console.
7.  Dead server-side dependencies (`express`, `dotenv`, `@google/genai`) and the `GEMINI_API_KEY` build define were removed.

Deploying rules is an explicit action you take: `firebase deploy --only firestore:rules,firestore:indexes`. New collections (`assessments`, `students`, `sessions`, `payments`, `audit_log`, `settings`, `testimonials`, `faqs`, `notification_templates`, `newsletter_subscribers`) are covered by the new rules and `firestore.indexes.json`.

---

## 🛠️ Technology Stack

*   **Frontend**: React 19, Vite 6, TypeScript, react-router-dom 7 (lazy routes), Framer Motion (motion).
*   **Styling**: Tailwind CSS 4 with the SLASA theme (UK royal blue / red / gold).
*   **Icons**: Lucide React.
*   **Backend**: Firebase Authentication + Firestore with hardened security rules, composite indexes and the Emulator Suite for local development.

---

## 📦 Directory Structure

```bash
├── .github/workflows/          # CI/CD: build + deploy to Firebase on push to main
├── .firebaserc                # Default Firebase project (hrma-de969)
├── firebase.json               # Hosting + Firestore + emulators config
├── firestore.rules             # Hardened security rules (v2)
├── firestore.indexes.json      # Composite indexes
├── firebase-applet-config.json# Firebase web app credentials
├── public/                     # robots.txt, sitemap.xml, favicon, og-cover, version.json
├── scripts/seed-demo.mjs       # Emulator demo data seeder
└── src/
    ├── admin/                  # Admin panel (RBAC pages + shared UI)
    ├── components/             # Navbar, Footer, TuitionCalculator…
    ├── context/AuthContext.tsx # Auth + role state
    ├── hooks/                  # useSiteSettings, usePageMeta
    ├── lib/                    # format/CSV helpers, audit logging
    ├── pages/                  # Public pages incl. BookAssessment, DynamicPage
    ├── versioning/             # MigrationManager, snapshots, preview mode, client sync
    ├── firebase.ts             # Firebase init (emulator-aware)
    ├── types.ts                # Domain types
    └── App.tsx                 # Router, lazy loading, SEO map, guards
```

---

## ⚙️ Setup and Installation

```bash
npm install
npm run dev            # local dev server on :3000
npm run build          # production build to dist/
npm run lint           # TypeScript check
npm run deploy         # build + firebase deploy (hosting, rules, indexes)
```

Firebase credentials live in `firebase-applet-config.json`. To point the app at your own project, replace that file's contents (see v1 README instructions).

---

## 🌍 Production Deployment

**You do NOT need Render, Vercel, Heroku or any server.** The entire backend is Firebase (Authentication + Firestore with security rules) and the frontend is a static SPA — Firebase Hosting serves it with free SSL + CDN on `*.web.app`. There is no Node/Express server to host anywhere.

Two ways to ship (both build, type-check and deploy `hosting` + `firestore.rules` + `firestore.indexes`):

### Option A — CLI (one command)
```bash
firebase login        # once, with the Google account that owns hrma-de969
npm run deploy        # vite build + firebase deploy
```
Deploys go to the **`slasa-uk`** Hosting site (`firebase.json → hosting.site`), i.e. https://slasa-uk.web.app — plus the hardened `firestore.rules` and composite indexes for the named database.

### Option B — GitHub Actions, push-to-deploy (recommended)
1. **GitHub** (this repo): `git push origin main` after committing changes.
2. **One-time secret**: Firebase console → Project settings → Service accounts → *Generate new private key* (project `hrma-de969`). Then GitHub repo → Settings → Secrets and variables → Actions → New repository secret: name `FIREBASE_SERVICE_ACCOUNT`, value = the whole JSON.
3. Every push to `main` now deploys automatically via `.github/workflows/firebase-deploy.yml` (deploy is skipped gracefully until the secret is set).

**Custom domain**: Firebase console → Hosting → Add custom domain (e.g. `slasa.co.uk`) — DNS CNAME to the `.web.app` host and Firebase provisions SSL automatically.

---

## 🧪 Local Demo with the Emulator

```bash
npm run emulators       # terminal 1: firebase emulators:start
npm run seed:demo       # terminal 2: seeds rich demo data
npm run dev:emulators   # terminal 3: Vite dev server wired to emulators
```

The seeding script never touches production — it only runs with the emulator host env vars.

---

## 📄 License

This project is licensed under the MIT License.
