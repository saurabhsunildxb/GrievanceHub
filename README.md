# GrievanceHub – Contractor Grievance Redressal System

A full-stack **Contractor Grievance Redressal System** built for infrastructure and EPC projects. Contractors submit package-scoped grievances, officers triage and resolve them across three escalation tiers (`LEVEL_1` → `LEVEL_2` → `LEVEL_3`), and a persistent DB-backed scheduler enforces Indian working-day SLAs (`Asia/Kolkata`), acknowledgement monitoring, pause/resume clarification loops, auto-closure, and notifications.

---

## Key Features

- **Multi-Role RBAC & Company Isolation:** 5 roles (`CONTRACTOR`, `LEVEL_1_OFFICER`, `LEVEL_2_OFFICER`, `LEVEL_3_OFFICER`, `ADMIN`) with strict company-level isolation for contractors.
- **Indian Working-Day SLA Engine (`Asia/Kolkata`):** Skips Sundays, 2nd & 4th Saturdays, and configured `Holiday` dates; submissions at/after `18:00 IST` or on non-working days start counting at `09:00 IST` on the next working day.
- **Multi-Tier Escalation & Breach Handling:** Monitors Level 1 acknowledgement (2 working days), Level 1 resolution (7 working days), Level 2 (5 working days), and Level 3 (5 working days), transitioning overdue Level 3 tickets to `BREACHED`.
- **SLA Pause/Resume & Auto-Close:** Clarification requests (`AWAITING_CONTRACTOR`) pause the SLA clock and extend deadlines by paused working days on reply; resolved grievances auto-close after 10 working days without contractor acceptance or dispute.
- **Precedence-Based Routing with Creation-Time Snapshots:** Routes by `(package, category)` specificity and `priority` tie-breaking, while snapshotting `L1`/`L2`/`L3` assignments at creation so rule updates only affect new grievances.
- **30-Day Duplicate Detection & Linking:** Flags similar subjects within the same company, package, and category over the last 30 days and allows linking (`linkedGrievanceId`).
- **Officer-Only Internal Notes & Attachments:** Internal notes and attachment metadata are strictly hidden from contractor accounts.
- **Analytics & Admin Console:** Open counts by level/category, working-day ageing buckets (`0_7`, `8_15`, `16_30`, `OVER_30`), average resolution working days, officer breach rates, admin CRUD, scheduler controls, and a dev-only persistent test clock.

---

## Tech Stack & Rationale

- **Frontend:** React 18, Vite, Tailwind CSS, React Router — fast SPA development, responsive utility-first UI, and clean client-side routing.
- **Backend:** Node.js, Express, Zod, `jsonwebtoken`, `bcryptjs` — lightweight REST API with strict schema validation, stateless JWT auth, and password hashing.
- **Database & ORM:** PostgreSQL + Prisma ORM — relational integrity for multi-tenant isolation, `timestamptz` UTC storage, atomic conditional updates for concurrent scheduler safety, and versioned SQL migrations.
- **Testing:** Jest + Supertest — integration testing against an isolated PostgreSQL schema (`schema=jest_test`).
- **Process Orchestration:** `concurrently` (root `npm run dev`) for single-command local startup; `docker-compose.yml` also included.

---

## Architecture & Project Structure

```text
Contractor-grievance-redressal/
├── client/                  # React + Vite + Tailwind CSS SPA
│   └── src/
│       ├── components/      # Navbar
│       ├── context/         # AuthContext (JWT session)
│       ├── pages/           # LoginPage, DashboardPage, GrievanceListPage,
│       │                    # CreateGrievancePage, GrievanceDetailPage, AdminPage
│       ├── services/        # api.js (REST client)
│       └── utils/           # formatters.js (IST dates, INR ₹, status/category labels)
├── server/                  # Express + Prisma REST API
│   ├── prisma/
│   │   ├── migrations/      # 5 incremental Prisma SQL migrations
│   │   ├── schema.prisma    # PostgreSQL data model
│   │   └── seed.js          # Idempotent seed script (preserves existing rules)
│   └── src/
│       ├── config/          # env.js, prisma.js
│       ├── controllers/     # auth, grievance, admin, notification, package, health
│       ├── middleware/      # auth, authorize, companyIsolation, validate, errorHandler
│       ├── routes/          # /api/health, /api/auth, /api/packages, /api/grievances,
│       │                    # /api/notifications, /api/admin
│       ├── services/        # Business logic, persistent scheduler, notification outbox
│       ├── tests/           # health, auth, grievance, stage3, stage4, routing suites
│       └── utils/           # istTime.js, testClock.js, jwt.js, password.js, errors.js
├── docker-compose.yml
└── package.json             # Root single-command scripts (concurrently)
```

---

## Database Structure

Defined in `server/prisma/schema.prisma`:

- **`Company`** (`1:N` `User`, `1:N` `Grievance`, `M:N` `Package` via `CompanyPackage`) — contractor organizations.
- **`User`** (`N:1` `Company`, `1:N` submitted/assigned `Grievance`, `GrievanceHistory`, `InternalNote`, `GrievancePause`, `Notification`) — holds `role`.
- **`Package`** (`M:N` `Company` via `CompanyPackage`, `1:N` `Grievance`, `RoutingRule`) — project packages.
- **`Grievance`** — core ticket with `grievanceNumber`, `category`, `status`, `currentLevel`, `acknowledgementDeadline`, `originalDeadline`, `currentDeadline`, `resolutionDeadline`, `amount` (`Decimal(14,2)`), `attachments` (`Json`), `linkedGrievanceId` (self-relation), `routingSnapshot` (`Json`), and lifecycle timestamps.
- **`RoutingRule`** — maps `(packageId?, category?, level)` by `priority` to `targetOfficerId` and `slaWorkingDays`.
- **`Holiday`** — configured Indian public holidays (`date @db.Date`).
- **`GrievanceHistory`** — immutable audit log of submissions, assignments, status transitions, escalations, breaches, resolutions, disputes, and auto-closures.
- **`InternalNote`** — officer/admin-only notes and `attachments` (`Json`), inaccessible to contractors.
- **`GrievancePause`** — tracks SLA pause/resume intervals (`pausedAt`, `resumedAt`, `pausedWorkingDays`).
- **`Notification` & `NotificationOutbox`** — in-app notifications plus transactional email outbox with `dedupeKey`, `attempts`, and retry state.
- **`ScheduledJob`** — DB lease table (`jobName`, `lockedUntil`, `lockedBy`, `lastRunAt`, `lastSuccessAt`, `lastError`, `runCount`).
- **`SystemSetting`** — key-value configuration (including dev-only `TEST_CLOCK_NOW`).

---

## Roles & Permissions

| Role | Scope & Permissions |
| :--- | :--- |
| `CONTRACTOR` | Submit grievances for own company's packages, check duplicates, link own-company grievances, view own-company grievances, respond to info requests, accept/dispute resolutions. Cannot access other companies or internal notes/attachments. |
| `LEVEL_1_OFFICER` | View and act on grievances at `LEVEL_1` (or assigned to them), add internal notes/attachments, acknowledge, start review, request info, post public responses, resolve. |
| `LEVEL_2_OFFICER` | View and act on grievances at `LEVEL_2` (or assigned to them), plus internal notes and workflow actions. |
| `LEVEL_3_OFFICER` | View and act on grievances at `LEVEL_3` (or assigned to them), plus internal notes and workflow actions. |
| `ADMIN` | Full visibility across all grievances, analytics, and internal notes; manages users, packages, holidays, routing rules, scheduler runs, and dev test clock. |

---

## Core Business Logic

### Grievance Workflow
1. **Submission (`SUBMITTED`):** Routed to `LEVEL_1`; `acknowledgementDeadline` (+2 working days) and `originalDeadline`/`currentDeadline` (+7 working days) calculated, and `routingSnapshot` captured for `L1`/`L2`/`L3`.
2. **Acknowledgement (`ACKNOWLEDGED`):** Officer acknowledges (`POST /:id/acknowledge`). Missing `acknowledgementDeadline` while `SUBMITTED` records a deduplicated `BREACHED` history entry and `SLA_WARNING` notifications without bypassing the lifecycle.
3. **Review (`UNDER_REVIEW`) & Clarification (`AWAITING_CONTRACTOR`):** Officer starts review (`POST /:id/start-review`). Requesting info (`POST /:id/request-info`) opens a `GrievancePause`; contractor reply (`POST /:id/respond-info`) closes the pause and extends `currentDeadline` by `pausedWorkingDays`.
4. **Resolution & Closure (`RESOLVED` → `CLOSED` / `REOPENED`):** Officer resolves (`POST /:id/resolve`) setting a 10-working-day `resolutionDeadline`. Contractor may `accept` (`CLOSED`) or `dispute` (`REOPENED`, +5 working days); otherwise the scheduler auto-closes after 10 working days.

### SLA & Escalation Rules
- **Timezone:** `Asia/Kolkata` (IST, UTC+05:30).
- **Working Days:** Skips **Sundays**, **2nd & 4th Saturdays**, and dates in the `Holiday` table.
- **18:00 IST Cutoff:** Submissions on non-working days or at/after `18:00:00 IST` start counting at `09:00:00 IST` on the next Indian working day.
- **Deadlines:** L1 Ack = **2 working days**, L1 Resolution = **7 working days**, L2 = **5 working days**, L3 = **5 working days**, Contractor Accept/Dispute = **10 working days**.
- **Scheduler (`schedulerService.js`):** Uses DB leases in `ScheduledJob` to run `ACKNOWLEDGEMENT_SLA_CHECK`, `SLA_ESCALATION` (`L1 → L2 → L3 → BREACHED`), `AUTO_CLOSE_RESOLVED`, and `NOTIFICATION_OUTBOX` atomically without cascading multiple tiers in one cycle.

### Routing & Creation-Time Snapshots
- `resolveRoutingForLevel` scores active rules by specificity: `(packageId, category)` (`3`) > `(packageId, null)` (`2`) > `(null, category)` (`1`) > global `(null, null)` (`0`), breaking ties by `priority` ascending, and falling back to the earliest active officer for the target role.
- `routingSnapshot` is saved at creation so updating or deactivating routing rules affects only newly created grievances—existing grievances retain their L1 officer and their saved L2/L3 escalation targets.

### Duplicate Detection
- `POST /api/grievances/check-duplicates` checks grievances in the same company, package, and category submitted within the last 30 days using normalized token Jaccard similarity (`>= 0.4`) and substring matching, allowing contractors to link `linkedGrievanceId`.

---

## Prerequisites & Local Setup

### Prerequisites
- **Node.js** `>= 18` and **npm**
- **PostgreSQL** running locally on port `5432` (with database `grievancehub` matching `server/.env.example`)

### Setup & Single-Command Startup (Without Docker)
1. Configure environment files:
   ```bash
   cp server/.env.example server/.env
   cp client/.env.example client/.env
   ```
2. Install all dependencies and initialize the database (generates Prisma client, applies migrations, seeds missing defaults without overwriting existing admin rules):
   ```bash
   npm run install:all
   npm run db:setup
   ```
3. Start both backend (`http://localhost:5000`) and frontend (`http://localhost:5173`) together with one command:
   ```bash
   npm run dev
   ```
   `npm run dev` runs `db:migrate && db:seed` safely and launches both services via `concurrently`.

### Docker Compose (Alternative)
`docker-compose.yml` is included for containerized startup (`docker compose up --build`), though Docker execution was not run in this verification environment.

---

## Sample Login Credentials

All seeded accounts share the password: **`Password123!`**

| Role | Email | Company |
| :--- | :--- | :--- |
| `CONTRACTOR` | `contractor1@bharatinfra.in` | Bharat Highway & Infra Pvt. Ltd. (`BHARAT-INFRA-01`) |
| `CONTRACTOR` | `contractor2@deccanroads.in` | Deccan Roadways & EPC Ltd. (`DECCAN-ROADS-02`) |
| `LEVEL_1_OFFICER` | `officer.l1@grievancehub.in` | Internal |
| `LEVEL_2_OFFICER` | `officer.l2@grievancehub.in` | Internal |
| `LEVEL_3_OFFICER` | `officer.l3@grievancehub.in` | Internal |
| `ADMIN` | `admin@grievancehub.in` | Internal |

---

## Testing & Dev Test Clock

Run the complete backend integration test suite from the repository root:
```bash
npm test
```
- Runs **6 Jest/Supertest suites (30 tests)** against an isolated PostgreSQL schema (`schema=jest_test`, configured via `server/src/tests/jest.setup.js` and `jest.globalSetup.js`) so `public` data is never modified.
- Build the frontend production bundle:
  ```bash
  npm run build
  ```
- **Dev Test Clock:** Admins can simulate time via `POST /api/admin/test-clock` (or the **Scheduler & Test Clock** tab in `/admin`) to test SLA cutoffs, escalations, and auto-closures. Automatically disabled (`403 Forbidden`) when `NODE_ENV=production`.

---

## API Endpoints

- **Health & Auth:** `GET /api/health`, `POST /api/auth/login`, `GET /api/auth/me`
- **Packages:** `GET /api/packages`
- **Grievances:** `GET /api/grievances/analytics`, `POST /api/grievances/check-duplicates`, `POST /api/grievances/auto-close`, `POST /api/grievances`, `GET /api/grievances`, `GET /api/grievances/:id`, `POST /api/grievances/:id/{acknowledge,start-review,request-info,respond-info,responses,resolve,accept,dispute}`, `GET|POST /api/grievances/:id/internal-notes`
- **Notifications:** `GET /api/notifications`, `PATCH /api/notifications/:id/read`, `PATCH /api/notifications/read-all`
- **Admin (`/api/admin`):** `GET /companies`, `GET|POST /users`, `PATCH /users/:id`, `GET|POST /packages`, `PATCH /packages/:id`, `GET|POST /holidays`, `PATCH|DELETE /holidays/:id`, `GET|POST /routing-rules`, `PATCH /routing-rules/:id`, `GET /scheduler/status`, `POST /scheduler/run`, `GET|POST /test-clock`, `POST /test-clock/reset`

---

## Environment Variables

- **`server/.env`:** `PORT`, `NODE_ENV`, `TZ` (`Asia/Kolkata`), `DATABASE_URL`, `JWT_SECRET`, `JWT_EXPIRES_IN`, `CORS_ORIGIN`
- **`client/.env`:** `VITE_API_URL` (`http://localhost:5000/api`)

---

## Screenshots

- _Placeholder: Login & Role-Based Dashboard (`docs/screenshots/dashboard.png`)_
- _Placeholder: Grievance Submission & Duplicate Detection (`docs/screenshots/create-grievance.png`)_
- _Placeholder: Grievance Detail, Audit Timeline & Internal Notes (`docs/screenshots/grievance-detail.png`)_
- _Placeholder: Admin Console – Routing Rules, Scheduler & Test Clock (`docs/screenshots/admin-console.png`)_

---

## Assumptions & Known Limitations

- **Attachments:** Grievance and internal-note attachments are stored as JSON metadata (`name`, `url`, `mimeType`, `sizeBytes`). Binary multipart file upload storage (`multer`/S3/local disk) is not implemented.
- **Email/Webhook Delivery:** `NotificationOutbox` persists and retries outbox records, marking them `SENT` when processed without an external SMTP/webhook provider configured.
- **Categories & Statuses:** `schema.prisma` defines 11 `GrievanceCategory` values and `IN_PROGRESS`/`PAUSED`/`REJECTED` statuses, while the active API validation and UI expose 7 categories and use `AWAITING_CONTRACTOR` for info-request pauses.
