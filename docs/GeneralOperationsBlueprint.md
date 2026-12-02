# PMOS — General Operations Board & Note Upload Breakdown

This document breaks down every requirement from the **PMOS — General Operations Board Blueprint** (12 pages) and the **Note Upload / Extraction** requirement, mapped against what already exists in PMOS.

---

## Quick Feasibility Assessment

### Phase 1 — Core Board & Fields (Can be implemented right away)
- Create the **5 General Operations pipelines** with all stages under the existing **General Operations** department.
- Add standardized **core & custom ticket fields** (`ticket_fields`), **P1–P4 priorities**, **Manager Review Status**, and **Saved Views / Filters** on the board.

### Phase 2 — Note Upload, Extraction & Attachments (1–2 days)
- Add multipart file upload + storage.
- Extract text from `.txt`, `.md`, `.csv`, `.docx`, and text-based `.pdf` files into editable `Note` records on the task.
- Store non-extractable files (images, scanned PDFs, etc.) as viewable and deletable attachments on the task/dashboard.

### Phase 3 — Management Dashboards 1–5 (Multi-day + data model clarification)
- **Dashboards 1, 2, 4, and 5** (Operations Overview, Employee Performance, Compliance & Deadlines, Pipeline Workload) can be computed from `Ticket`, `Note`, and `User` data once the new fields are in place.
- **Dashboard 3 (Portfolio Financial Overview)** tracks monthly rental income, operating expenses, net cash flow, cash position, etc. PMOS does not currently have a rent/accounting ledger, so this needs either ticket-based aggregation or a dedicated monthly property financial entry form.

---

## 1. General Operations Department & 5 Pipelines

All 5 pipelines live under the existing **General Operations** department (`server/prisma/seed.ts` already seeds `"General Operations"`).

### Pipeline 01 — Utilities & Service Accounts
- **Focus:** Utility accounts, billing, transfers, service status, and payment confirmations.
- **Stages:**
  1. New Request
  2. Account Verification
  3. Action in Progress
  4. Awaiting Provider
  5. Payment / Confirmation Pending
  6. Manager Review
  7. Completed
  8. On Hold
- **Task Examples:**
  - Water account setup / transfer
  - Sewer account payment
  - Electric account transfer
  - Gas account setup
  - Trash service cancellation
  - Utility balance verification
  - Utility shutoff prevention
  - Utility payment confirmation

### Pipeline 02 — Financial Operations & Cash Flow
- **Focus:** Portfolio cash flow, expenses, reporting, payment obligations, reconciliations, and financial reviews.
- **Stages:**
  1. New Financial Task
  2. Data Collection
  3. Processing / Reconciliation
  4. Awaiting Payment / Third Party
  5. Financial Review
  6. Manager Review
  7. Completed
  8. On Hold
- **Task Examples:**
  - Monthly portfolio cash flow report
  - Monthly property income reconciliation
  - Expense reconciliation
  - Loan payment verification
  - Property operating expense report
  - Portfolio financial review
  - Payment processing
  - Financial discrepancy investigation
  - Monthly profitability assessment

### Pipeline 03 — Taxes, Compliance & Legal
- **Focus:** Municipal, regulatory, tax, legal, and compliance obligations across the portfolio.
- **Stages:**
  1. New Compliance Task
  2. Requirements Verification
  3. Documentation / Application
  4. Awaiting Municipality / Agency
  5. Correction / Resolution in Progress
  6. Manager Review
  7. Resolved / Completed
  8. On Hold
- **Task Examples:**
  - Property tax payment
  - Tax lien resolution
  - POS application
  - Certificate of Compliance
  - Municipal inspection
  - Property violation
  - Permit application
  - Licensing renewal
  - Legal notice
  - Court-related follow-up
  - Eviction coordination

### Pipeline 04 — Financing, Banking & Insurance
- **Focus:** Refinancing, banking relationships, insurance policies, claims, and financing-related obligations.
- **Stages:**
  1. New Request
  2. Institution / Provider Contact
  3. Requirements & Documents
  4. Submitted / Under Review
  5. Awaiting Institution
  6. Terms / Approval Review
  7. Execution / Closing
  8. Completed
  9. On Hold
- **Task Examples:**
  - Cash-out refinance
  - Loan renewal
  - Credit union follow-up
  - Bank account inquiry
  - Loan documentation
  - Insurance renewal
  - Insurance claim
  - Loan payoff request
  - Loan term comparison
  - Financing feasibility assessment

### Pipeline 05 — General Admin & Special Projects
- **Focus:** Internal administrative work, company-wide projects, research, and management directives.
- **Stages:**
  1. New Assignment
  2. Planning / Research
  3. In Progress
  4. Awaiting Input
  5. Submission / Review
  6. Manager Review
  7. Revision Requested
  8. Completed
  9. On Hold
- **Task Examples:**
  - SOP development
  - Software research
  - PMOS system updates
  - Internal meetings
  - Administrative documentation
  - Special projects
  - Management directives
  - Research assignments
  - Company process improvements

---

## 2. Standardized Ticket Fields, Priorities, SLAs & Managerial Review

PMOS already supports `Ticket.fields` (JSON) driven by `Pipeline.ticket_fields`, plus top-level `title`, `property`, `assigned_to`, `due_date`, `priority`, `created_at`, and `completed_at`.

### 2.1 Core & Custom Fields Across All 5 Pipelines

- **Identification & Ownership**
  - **Task Title** (`Text`, Required) — maps to `Ticket.title`
  - **Assigned To** (`User`, Required) — maps to `Ticket.assigned_to`
  - **Task Category** (`Dropdown`, Required) — pipeline-specific categories
  - **Priority** (`Dropdown`, Required) — `P1 — Critical`, `P2 — High`, `P3 — Normal`, `P4 — Low`

- **Property & Entity**
  - **Property Name** (`Dropdown`, Required where applicable) — standardized `Property` list + `Portfolio-Wide`, `Corporate / Administrative`, `Not Property-Specific`
  - **Property Address** (`Text`, Required where applicable) — auto-filled from `Property.address` or editable
  - **Entity / LLC** (`Dropdown`, Required where applicable) — standardized LLC/Entity list

- **Dates & Deadlines**
  - **Task Created Date** (`Date`, Required) — maps to `Ticket.created_at`
  - **Delivery Deadline** (`Date`, Required) — maps to `Ticket.due_date`
  - **Last Update Date** (`Date`, Required) — auto-updated when ticket, fields, or notes change
  - **Next Follow-Up Date** (`Date`, Required when pending) — required in waiting/pending stages
  - **Completion Date** (`Date`, Upon completion) — maps to `Ticket.completed_at`

- **Financials**
  - **Estimated Cost** (`Currency`, Optional)
  - **Actual Cost** (`Currency`, Optional)
  - **Amount Involved** (`Currency`, Optional)

- **External & Status Details**
  - **External Contact** (`Text`, Optional)
  - **Contact / Provider** (`Text`, Optional)
  - **Waiting On** (`Text`, Optional) — person, vendor, institution, or third party
  - **Reason for Delay / Hold** (`Text`, When applicable) — required when `On Hold` or deadline extended

- **Managerial Review**
  - **Manager Approval Required** (`Yes / No`, Required)
  - **Manager Review Status** (`Dropdown`, Required) — `Not Required`, `Pending Review`, `Approved`, `Revisions Required`, `Rejected / Reconsider`

- **Details & Documentation**
  - **Task Description** (`Text`, Recommended)
  - **Expected Deliverable** (`Text`, Recommended)
  - **Task Notes** (`Text / Updates`, Required) — maps to `Note` + uploaded/extracted notes
  - **Documentation / Attachments** (`File`, As applicable)
  - **Completion Summary** (`Text`, Upon completion)

### 2.2 Priority Levels & SLA Policy
- **P1 — Critical:** Initial response immediately; target delivery same day or as directed.
- **P2 — High:** Initial response within 1 business day; target delivery 1–3 business days.
- **P3 — Normal:** Initial response within 1 business day; target delivery 3–5 business days.
- **P4 — Low:** Initial response within 2 business days; target delivery 5–10 business days or assigned timeline.

### 2.3 Operating & Validation Rules
- Every task must have an owner (`Assigned To`) and `Delivery Deadline`.
- Tasks in waiting/pending stages (`Awaiting Provider`, `Awaiting Institution`, `Awaiting Input`, `Awaiting Municipality / Agency`, `Awaiting Payment / Third Party`) require `Next Follow-Up Date` and `Waiting On`.
- Moving to `On Hold` or extending a past/imminent deadline requires `Reason for Delay / Hold`.
- Moving to `Completed` / `Resolved / Completed` requires `Completion Summary` (and supporting documentation where applicable).

### 2.4 Managerial Review Workflow
1. Task assigned (owner, priority, and deadline established).
2. Work completed and documented (notes, files, and findings updated).
3. If `Manager Approval Required = Yes`, moving to `Manager Review` sets status to `Pending Review`.
4. If management sets `Revisions Required`, the task stays active until addressed (reopened tasks are tracked for metrics).
5. Closed / Completed once approved or resolved.

---

## 3. Note Upload, Text Extraction & Attachment Management

> "Make it so we can also upload notes for each pipeline/stage and not just type them, when uploaded, it should be extracted to the notes of the task for which it's uploaded and saved, should be editable and all still, if not extractable, then viewable on the dashboard, deletable etc."

### Requested Behavior
1. **Upload on Task / Stage:**
   - Users can upload a file directly in the task's Notes / Documentation area (for any pipeline/stage), alongside typing notes manually.
2. **Text Extraction into Editable Task Note:**
   - For extractable files (`.txt`, `.md`, `.csv`, `.docx`, text-based `.pdf`), the backend extracts the text content and saves it as a standard `Note` on that task (recording the source filename and stage).
   - Once saved as a `Note`, it behaves like any typed note: **editable** and **deletable** via the existing `Note` CRUD endpoints.
3. **Fallback for Non-Extractable Files:**
   - For images (`.png`, `.jpg`, `.webp`), scanned/image-only PDFs, or other binary files (`.xlsx`, etc.) where text cannot be extracted:
     - Store the file as a **Task Attachment** linked to the ticket (and stage).
     - **Viewable** on the task / dashboard (inline preview for images/PDFs, download link for other types).
     - **Deletable** by authorized users.

### Technical Additions Needed
- **Database:** New `TicketAttachment` model storing `id`, `ticket_id`, `file_name`, `mime_type`, `size`, `url` / storage key, `uploaded_by`, `stage_index`, `extracted_note_id` (optional), and `created_at`.
- **Storage:** External object storage (S3 / Cloudflare R2 / Supabase Storage) is recommended since Render's local disk is ephemeral across deploys.
- **Backend Parsing:** `multer` (already in `server/package.json`) + `pdf-parse` (for PDFs) + `mammoth` (for `.docx`) + UTF-8 read (for `.txt` / `.md` / `.csv`).

---

## 4. Management Dashboards, Navigation & Saved Views

### 4.1 Five Management Dashboards

1. **Dashboard 1 — General Operations Overview**
   - Total Active Tasks
   - Overdue Tasks
   - Due Today
   - Pending Manager Review
   - Critical / High Priority (`P1` / `P2`)
   - Completed This Month

2. **Dashboard 2 — Employee Performance & Accountability**
   - Tasks Assigned, Active Tasks, Tasks Completed, Overdue Tasks
   - Completion Rate (`Tasks Completed / Tasks Assigned * 100`)
   - On-Time Completion Rate (`Tasks Completed On Time / Tasks Completed * 100`)
   - Average Completion Time
   - Pending Tasks & Pending Review
   - Task Updates Compliance (updated within 3 business days)
   - Reopened Tasks

3. **Dashboard 3 — Portfolio Financial Overview (Monthly)**
   - Total Monthly Rental Income
   - Total Monthly Operating Expenses
   - Net Operating Cash Flow & Portfolio Cash Flow
   - Cash Flow Per Property
   - Outstanding Property Obligations
   - Breakdowns: Utility, Tax, Insurance, Loan / Debt Payments, Repairs & Maintenance, Vacancy-Related Lost Income
   - Total Portfolio Cash Position & Cash Flow Trend

4. **Dashboard 4 — Compliance & Deadline Tracker**
   - Upcoming Deadlines (Next 30 Days & Next 60 Days)
   - Overdue Compliance Tasks
   - Open Tax Liens
   - Open POS / Compliance Issues
   - Pending Municipal Applications
   - Insurance Expirations
   - Property Tax Deadlines

5. **Dashboard 5 — Pipeline Workload**
   - Per-pipeline counts across all 5 General Operations pipelines:
     - Open, Pending / Waiting, Overdue, In Review, Completed / Resolved

### 4.2 Recommended Navigation Layout & Saved Views

- **Management Overview:** Active Tasks, Overdue, Due Today, Pending Review
- **Operations Pipelines:** Pipelines 01–05
- **Saved Views:**
  - **My Tasks:** `Assigned To = Current User` AND `Status != Completed`
  - **Overdue Tasks:** `Deadline < Today` AND `Status != Completed`
  - **Due Today:** `Deadline = Today` AND `Status != Completed`
  - **Due This Week:** `Deadline within next 7 days` AND `Status != Completed`
  - **Critical & High Priority:** `Priority = P1 or P2` AND `Status != Completed`
  - **Pending Review:** `Manager Review Status = Pending Review`
  - **Waiting on Third Parties:** `Stage = Awaiting Provider / Awaiting Institution / Awaiting Input`
  - **Tasks on Hold:** `Status = On Hold`
  - **No Recent Updates:** `Last Update Date older than 3 business days` AND `Status != Completed`
  - **Completed This Month:** `Completion Date = Current Month`
  - **Tasks by Employee:** Group by `Assigned To`
  - **Tasks by Property:** Group by `Property`
- **Reporting:** Monthly Portfolio Cash Flow, Employee Performance, Compliance & Deadline Report, Pipeline Workload, Completed Tasks This Month

---

## 5. Open Questions Before Implementation

1. **Phasing:** Should we start with **Phase 1** (the 5 General Operations pipelines, stages, standardized fields, priorities, Manager Review Status, and Saved Views), then implement **Note Upload/Extraction** and **Dashboards**? Start with phase 1
2. **File storage for uploaded notes/attachments:** Do you have an S3 / Cloudflare R2 / Supabase bucket for file storage in production (since Render's local disk resets on redeploy), or should we store attachments in Postgres (`bytea`) for now? Store the attachments in the postgres database 
3. **Original file retention:** When text *is* extracted from a file into an editable `Note`, should we also keep the original uploaded file attached on the ticket? yes
4. **Portfolio Financial Overview (Dashboard 3):** Where should monthly rental income, vacancy loss, and cash position come from — financial tickets, or a dedicated monthly property financial entry form? from the financial tickets
5. **Entity / LLC & Task Category lists:** Do you have the exact list of **Entity / LLC** names and **Task Categories** per pipeline, or should we seed editable defaults? seed editable defaults
6. **Validation strictness:** Should rules like *"Waiting stages require Next Follow-Up Date"* and *"On Hold requires Reason for Delay"* be strictly enforced on stage transitions, or soft warnings? be strictly enforced
