# PMOS — General Operations Task Sheet

Step-by-step checklist for working through the General Operations Blueprint one task at a time.

---

## Phase 1 — General Operations Pipelines, Fields & Review Flow

### Task 1.1 — Seed the 5 General Operations Pipelines & Stages
- **Status:** `[x] Done`
- **Files:** `server/prisma/seedData.ts`, `server/prisma/seed.ts`
- **What will be implemented:**
  - Add the 5 pipelines under the `General Operations` department:
    - `01 — Utilities & Service Accounts` (8 stages)
    - `02 — Financial Operations & Cash Flow` (8 stages)
    - `03 — Taxes, Compliance & Legal` (8 stages)
    - `04 — Financing, Banking & Insurance` (9 stages)
    - `05 — General Admin & Special Projects` (9 stages)
  - Configure `tag_field` (`P1 — Critical`, `P2 — High`, `P3 — Normal`, `P4 — Low` with SLA days `1`, `3`, `5`, `10`) and `category_field` options for each pipeline.
- **Done when:** Running `npm run seed` creates all 5 pipelines under `General Operations` and they appear on the Board.

### Task 1.2 — Add New Custom Field Types (`currency`, `date`, `yes_no`, `property_select`, `entity_select`)
- **Status:** `[x] Done`
- **Files:** `client/src/types/pmos.ts`, `client/src/components/FieldBuilder.tsx`, `client/src/pages/Board.tsx`, `client/src/components/TicketDrawer.tsx`
- **What will be implemented:**
  - Support `currency`, `date`, `yes_no`, `property_select` (properties + `Portfolio-Wide`, `Corporate / Administrative`, `Not Property-Specific`, with auto-filled `Property Address`), and `entity_select` (Entity / LLC dropdown).
  - Add standardized `ticket_fields` to all 5 General Operations pipelines in `seed.ts` / `seedData.ts`.
- **Done when:** Creating or editing a ticket in any General Operations pipeline renders all blueprint fields with the right inputs.

### Task 1.3 — Ticket Tracking Metadata & Managerial Review Fields
- **Status:** `[x] Done`
- **Files:** `server/prisma/schema.prisma`, `server/src/api/client/tickets/handlers/update-ticket.ts`, `server/src/api/client/notes/handlers/`
- **What will be implemented:**
  - Add `last_updated_at`, `next_follow_up_at`, `manager_approval_required`, `manager_review_status`, and `reopened_count` to `Ticket` (and run Prisma migration).
  - Automatically refresh `last_updated_at` whenever a ticket, its fields, stage, or notes are updated.
  - Increment `reopened_count` if a ticket moves to `Revisions Required` or is moved back out of `Completed`.
- **Done when:** Ticket updates and managerial review changes persist in Postgres and update `last_updated_at`.

### Task 1.4 — Timeline & Stage Transition Rules
- **Status:** `[x] Done`
- **Files:** `server/src/api/client/tickets/handlers/create-ticket.ts`, `server/src/api/client/tickets/handlers/update-ticket.ts`, `client/src/components/TicketDrawer.tsx`
- **What will be implemented:**
  - Require `Assigned To` and `Delivery Deadline` on General Operations tickets.
  - Enforce/prompt for `Next Follow-Up Date` and `Waiting On` in waiting stages (`Awaiting Provider`, `Awaiting Institution`, `Awaiting Input`, `Awaiting Municipality / Agency`, `Awaiting Payment / Third Party`).
  - Enforce/prompt for `Reason for Delay / Hold` when moving to `On Hold` or extending a deadline.
  - Enforce/prompt for `Completion Summary` on completion and block completion while `Manager Review Status` is `Revisions Required` or `Pending Review` (if approval is required).
- **Done when:** Invalid transitions are caught cleanly with clear UI messages.

---

## Phase 2 — Note Upload, Text Extraction & Task Attachments

### Task 2.1 — Attachment Model & Storage Service
- **Status:** `[x] Done`
- **Files:** `server/prisma/schema.prisma`, `server/src/services/storage.service.ts`
- **What will be implemented:**
  - Add `TicketAttachment` model (`id`, `ticket_id`, `stage_index`, `file_name`, `mime_type`, `size`, `storage_key`, `extracted_note_id`, `uploaded_by`, `created_at`) and run migration.
  - Implement file storage adapter (S3 / R2 / Supabase or DB/local dev fallback).
- **Done when:** Files can be saved, read, and deleted cleanly through the storage service.

### Task 2.2 — Note File Upload & Text Extraction API
- **Status:** `[x] Done`
- **Files:** `server/package.json`, `server/src/services/noteExtractor.service.ts`, `server/src/api/client/tickets/`
- **What will be implemented:**
  - Install `pdf-parse` and `mammoth`.
  - Extract text from `.txt`, `.md`, `.csv`, `.docx`, and text-based `.pdf` into a standard editable `Note` on the ticket (tagged with stage & filename).
  - Fall back to `TicketAttachment` for non-extractable files (images, scanned PDFs, `.xlsx`, etc.).
  - Add endpoints to upload, list, preview/download, and delete attachments.
- **Done when:** Uploading a text/PDF/Word note creates an editable `Note`, and uploading an image/scanned file saves a viewable & deletable attachment.

### Task 2.3 — Note Upload & Attachment Preview UI
- **Status:** `[x] Done`
- **Files:** `client/src/components/TicketDrawer.tsx`, `client/src/pages/Board.tsx`
- **What will be implemented:**
  - Add **"Upload Note / File"** button & dropzone in the Notes section of `TicketDrawer`.
  - Show extracted notes immediately in the editable Notes list.
  - Display non-extractable attachments with inline preview (images/PDFs), download, and delete actions.
- **Done when:** Users can upload notes or files per task/stage, edit extracted notes, and preview/delete attachments from the UI.

---

## Phase 3 — Saved Views, Navigation & Management Dashboards

### Task 3.1 — Saved Views & Board Filters
- **Status:** `[x] Done`
- **Files:** `client/src/pages/Board.tsx`, `client/src/components/Navbar.tsx`
- **What will be implemented:**
  - Add the 12 Saved Views (`My Tasks`, `Overdue Tasks`, `Due Today`, `Due This Week`, `Critical & High Priority`, `Pending Review`, `Waiting on Third Parties`, `Tasks on Hold`, `No Recent Updates`, `Completed This Month`, `Tasks by Employee`, `Tasks by Property`).
  - Reorganize navigation into **Management Overview**, **Operations Pipelines (01–05)**, **Saved Views**, and **Reporting**.
- **Done when:** Clicking any Saved View filters or groups tickets accurately.

### Task 3.2 — Backend Dashboard & Reporting Endpoints (Dashboards 1, 2, 4, 5)
- **Status:** `[x] Done`
- **Files:** `server/src/api/client/operations-dashboard.ts`, `server/src/api/client/index.ts`
- **What will be implemented:**
  - **Dashboard 1:** General Operations Overview metrics.
  - **Dashboard 2:** Employee Performance & Accountability metrics (assigned, completed, overdue, completion rate, on-time rate, avg completion time, update compliance, reopened tasks).
  - **Dashboard 4:** Compliance & Deadline Tracker (30/60-day deadlines, overdue compliance, tax liens, POS issues, municipal apps, insurance expirations, property tax deadlines).
  - **Dashboard 5:** Pipeline Workload counts across all 5 pipelines.
- **Done when:** All 4 endpoints return accurate live counts from Postgres.

### Task 3.3 — Portfolio Financial Overview (Dashboard 3)
- **Status:** `[x] Done`
- **Files:** `server/prisma/schema.prisma`, `server/src/api/client/operations-dashboard.ts` (exact scope depends on data-source decision)
- **What will be implemented:**
  - Monthly portfolio financial tracking (rental income, operating expenses, net cash flow, cash flow per property, utility/tax/insurance/loan/R&M/vacancy breakdowns, cash position, cash flow trend).
- **Done when:** Monthly portfolio financial metrics render accurately for management review.

### Task 3.4 — Management Dashboard Frontend UI
- **Status:** `[x] Done`
- **Files:** `client/src/pages/OperationsDashboard.tsx`, `client/src/App.tsx`
- **What will be implemented:**
  - Build the Management Overview & Reporting UI for Dashboards 1–5 and Monthly Management Review view.
- **Done when:** Management can view all KPIs, charts, and drill-downs without opening individual tickets.

---

## Phase 4 — Tests & Deployment
- [x] **Task 4.1:** Add backend tests for General Operations pipelines, stage validation, note extraction, and dashboard metrics (`tests/unit/general-ops.test.ts`, `tests/api/operations-dashboard.test.ts`).
- [x] **Task 4.2:** Run `npm run build` in `server/` and `client/` and verify zero TypeScript/build errors.
- [x] **Task 4.3:** Run migrations and seed on production.

---

## Live Database Rollout & Reseed Checklist

Because we are developing against the local Docker Postgres database, track every live DB action needed before/after deploying to production (Aiven Postgres):

1. **Task 1.1 — Reseed Pipelines (Non-destructive):**
   - Run `npm run seed` (with `DATABASE_URL` pointing to the live DB) to create the 5 General Operations pipelines (`utilities`, `financial_ops`, `taxes_compliance`, `financing_banking`, `general_admin`) under `General Operations` with default `Priority` tags and `Task Category` options.
   - *Safe for live data:* `seed.ts` uses `upsert` on pipelines, keeps existing user credentials/roles, and skips existing sample tickets.
   - *(Note: If you only want to update `category_field` on existing pipelines without running the full seed, use `npm run seed:categories`.)*
2. **Task 1.2+ — Migrations & Reseeds Needed on Live DB:**
   - `Task 1.2`: Re-run `npm run seed` so standardized `ticket_fields` (`currency`, `date`, `yes_no`, `property_select`, `entity_select`) are applied to the 5 General Operations pipelines.
   - `Task 1.3`: Run `npx prisma db push` (or `migrate deploy`) for `Ticket` tracking & managerial review columns (`last_updated_at`, `next_follow_up_at`, `manager_approval_required`, `manager_review_status`, `reopened_count`).
   - `Task 2.1`: Run `npx prisma db push` (or `migrate deploy`) for the `TicketAttachment` table (file bytes are stored in Postgres `Bytes`, so no external S3 bucket env vars are required on Render).
   - `Task 2.2`: Ensure `server` production build runs `npm install` so `pdf-parse` and `mammoth` are installed.
   - `Task 3.3`: Run `npx prisma db push` (or `migrate deploy`) for `PropertyFinancialRecord` table.

