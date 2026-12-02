# PMOS — General Operations Blueprint Implementation Plan

Actionable task breakdown for implementing [GeneralOperationsBlueprint.md](GeneralOperationsBlueprint.md) across the PMOS backend (`server/`) and frontend (`client/`).

---

## Phase 1 — General Operations Pipelines, Standardized Fields & Priorities

### 1.1 Seed & Configure the 5 General Operations Pipelines
- [ ] Add pipeline definitions & seed data in `server/prisma/seedData.ts` and `server/prisma/seed.ts` under the `"General Operations"` department:
  - `utilities` — **01 — Utilities & Service Accounts** (8 stages: `New Request`, `Account Verification`, `Action in Progress`, `Awaiting Provider`, `Payment / Confirmation Pending`, `Manager Review`, `Completed`, `On Hold`)
  - `financial_ops` — **02 — Financial Operations & Cash Flow** (8 stages: `New Financial Task`, `Data Collection`, `Processing / Reconciliation`, `Awaiting Payment / Third Party`, `Financial Review`, `Manager Review`, `Completed`, `On Hold`)
  - `taxes_compliance` — **03 — Taxes, Compliance & Legal** (8 stages: `New Compliance Task`, `Requirements Verification`, `Documentation / Application`, `Awaiting Municipality / Agency`, `Correction / Resolution in Progress`, `Manager Review`, `Resolved / Completed`, `On Hold`)
  - `financing_banking` — **04 — Financing, Banking & Insurance** (9 stages: `New Request`, `Institution / Provider Contact`, `Requirements & Documents`, `Submitted / Under Review`, `Awaiting Institution`, `Terms / Approval Review`, `Execution / Closing`, `Completed`, `On Hold`)
  - `general_admin` — **05 — General Admin & Special Projects** (9 stages: `New Assignment`, `Planning / Research`, `In Progress`, `Awaiting Input`, `Submission / Review`, `Manager Review`, `Revision Requested`, `Completed`, `On Hold`)
- [ ] Define `category_field` options and `tag_field` (`Priority`: `P1 — Critical`, `P2 — High`, `P3 — Normal`, `P4 — Low` with SLA days `1`, `3`, `5`, `10`) for all 5 pipelines.
- [ ] Define standardized `ticket_fields` template shared across all 5 General Operations pipelines.

### 1.2 Extend Field Types, Priority & Property/Entity Support
- [ ] Update `PipelineField` types in `client/src/types/pmos.ts` and `client/src/components/FieldBuilder.tsx` to support:
  - `currency` (numeric `$` input)
  - `date` (date picker)
  - `yes_no` (boolean toggle / Yes-No select)
  - `property_select` (pulls from `Property` list + `Portfolio-Wide`, `Corporate / Administrative`, `Not Property-Specific`, and auto-populates `Property Address`)
  - `entity_select` (standardized Entity / LLC dropdown)
- [ ] Add `Entity` / LLC list configuration (either on `Property` model or a dedicated `Entity` / lookup config in `AdminSettings.tsx`).
- [ ] Update `Board.tsx` and `TicketDrawer.tsx` to render and validate the new field types (`currency`, `date`, `yes_no`, `property_select`, `entity_select`).

### 1.3 Ticket Metadata, Audit Timestamps & Managerial Review
- [ ] Update `Ticket` schema (`server/prisma/schema.prisma`) if needed for indexed reporting fields:
  - `last_updated_at` (auto-updated whenever ticket fields, stage, or notes change)
  - `next_follow_up_at` (`DateTime?`)
  - `manager_approval_required` (`Boolean @default(false)`)
  - `manager_review_status` (`String?` — `Not Required`, `Pending Review`, `Approved`, `Revisions Required`, `Rejected / Reconsider`)
  - `reopened_count` (`Int @default(0)`) — incremented when a task moves to `Revisions Required` or back out of `Completed`
- [ ] Update `server/src/api/client/tickets/handlers/update-ticket.ts` and `note` handlers to refresh `last_updated_at` automatically.
- [ ] Add validation / guardrails (or soft warnings, per confirmation) on stage transitions:
  - Waiting stages require `Next Follow-Up Date` and `Waiting On`
  - `On Hold` or deadline extension requires `Reason for Delay / Hold`
  - `Completed` / `Resolved / Completed` requires `Completion Summary` and blocks closure if `Manager Review Status` is `Revisions Required` or `Pending Review` when approval is required

---

## Phase 2 — Note Upload, Text Extraction & Task Attachments

### 2.1 Database & Storage Setup
- [ ] Add `TicketAttachment` model to `server/prisma/schema.prisma`:
  - `id`, `ticket_id`, `stage_index`, `file_name`, `mime_type`, `size`, `storage_key` / `url`, `extracted_note_id` (optional), `uploaded_by`, `created_at`
- [ ] Run Prisma migration (`npx prisma migrate dev`).
- [ ] Implement file storage service (`server/src/services/storage.service.ts`) supporting S3 / R2 / Supabase (or DB/local fallback for dev).

### 2.2 File Upload & Text Extraction API
- [ ] Install extraction dependencies in `server/`: `pdf-parse` (PDF text extraction) and `mammoth` (`.docx` extraction); `multer` is already installed.
- [ ] Create `server/src/services/noteExtractor.service.ts`:
  - `.txt`, `.md`, `.csv` → UTF-8 text decode
  - `.docx` → `mammoth.extractRawText()`
  - `.pdf` → `pdf-parse` (if extracted text is non-empty, treat as extractable; if empty/scanned PDF, fall back to attachment-only)
  - Images (`.png`, `.jpg`, `.jpeg`, `.webp`), `.xlsx`, etc. → non-extractable (attachment-only)
- [ ] Add endpoints under `server/src/api/client/tickets/`:
  - `POST /api/v1/client/tickets/:id/notes/upload` — accepts `file` + optional `stage_index`:
    - If extractable: creates a `Note` on the ticket (with stage/filename header) so it is immediately editable & deletable, and optionally links the `TicketAttachment`.
    - If not extractable: saves `TicketAttachment` so it is viewable & deletable on the task/dashboard.
  - `GET /api/v1/client/tickets/:id/attachments` & `GET /api/v1/client/attachments/:attachmentId` (download / inline preview).
  - `DELETE /api/v1/client/attachments/:attachmentId` (deletes attachment record + stored file).

### 2.3 Frontend Note Upload & Attachment UI
- [ ] Update `client/src/components/TicketDrawer.tsx`:
  - Add **"Upload Note / File"** button & drag-and-drop area in the Notes section (and per stage if viewing stage notes).
  - Show feedback when text is extracted into an editable `Note` vs. saved as a viewable attachment.
  - Render **Attachments** list with inline preview (images/PDFs), download button, and delete button.
- [ ] Surface attachment count / preview indicator on `Board.tsx` ticket cards and dashboard views.

---

## Phase 3 — Saved Views, Navigation & Management Dashboards

### 3.1 Saved Views & Board Filters
- [ ] Add Saved Views filter bar / sidebar in `client/src/pages/Board.tsx` (or a dedicated Operations Overview view):
  - `My Tasks`
  - `Overdue Tasks`
  - `Due Today`
  - `Due This Week`
  - `Critical & High Priority` (`P1` / `P2`)
  - `Pending Review`
  - `Waiting on Third Parties`
  - `Tasks on Hold`
  - `No Recent Updates` (`> 3 business days` since `last_updated_at`)
  - `Completed This Month`
  - `Tasks by Employee` (grouped)
  - `Tasks by Property` (grouped)

### 3.2 Backend Analytics & Reporting Endpoints
- [ ] Create `server/src/api/client/operations-dashboard.ts` (role-gated for `admin` / `team_lead` where appropriate):
  - `GET /overview` — **Dashboard 1:** Active, Overdue, Due Today, Pending Review, P1/P2, Completed This Month.
  - `GET /employee-performance` — **Dashboard 2:** Per-employee assigned, active, completed, overdue, completion rate, on-time rate, avg completion time, pending review, update compliance, reopened tasks.
  - `GET /compliance-deadlines` — **Dashboard 4:** Upcoming 30/60 days, overdue compliance, open tax liens, open POS/compliance issues, pending municipal apps, insurance expirations, property tax deadlines.
  - `GET /pipeline-workload` — **Dashboard 5:** Counts by pipeline (01–05) for open, waiting/pending, overdue, review, completed.
  - `GET /financial-overview` — **Dashboard 3:** Monthly portfolio financial metrics (pending confirmation of data source: financial tickets vs. monthly property financial entry model).

### 3.3 Frontend Navigation & Management Dashboard UI
- [ ] Update `client/src/components/Navbar.tsx` to organize:
  - **Management Overview**
  - **Operations Pipelines** (01–05)
  - **Saved Views**
  - **Reporting**
- [ ] Create `client/src/pages/OperationsDashboard.tsx` (using `apexcharts` / `react-apexcharts` already installed in `client/package.json`) with tabs/sections for Dashboards 1–5 and Monthly Management Review export/summary.

---

## Phase 4 — Verification & Rollout
- [ ] Add unit/integration tests in `server/tests/` for:
  - General Operations pipeline seeding & stage transitions
  - Note upload & text extraction (`.txt`, `.docx`, `.pdf`, and image fallback)
  - Attachment preview/delete permissions
  - Dashboard metric calculations (overdue, on-time rate, SLA, workload)
- [ ] Run `npm run build` in `server/` and `client/` to verify TypeScript compilation.
- [ ] Deploy migrations and run seed on production database.

