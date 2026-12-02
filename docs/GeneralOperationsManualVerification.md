# PMOS — Manual Verification Guide

Step-by-step guide to manually verify every change from the **PMOS — General Operations Board Blueprint** (12 pages) and the **Note Upload / Extraction** requirement in the live app (`http://localhost:5173`).

---

## 1. General Operations Board & 5 Pipelines
- **Blueprint Reference:** Pages 1–4 (Sections 1–6: Board Structure & Pipelines 01–05)
- **App Page:** `/board` → **General Operations** department tab
- **What to Verify:**
  1. Click the **General Operations** department tab.
  2. Confirm all 5 pipelines appear:
     - `01 — Utilities & Service Accounts` (8 stages: `New Request`, `Account Verification`, `Action in Progress`, `Awaiting Provider`, `Payment / Confirmation Pending`, `Manager Review`, `Completed`, `On Hold`)
     - `02 — Financial Operations & Cash Flow` (8 stages)
     - `03 — Taxes, Compliance & Legal` (8 stages)
     - `04 — Financing, Banking & Insurance` (9 stages)
     - `05 — General Admin & Special Projects` (9 stages)
  3. Confirm the SLA banner above each pipeline shows `P1 — Critical 1d · P2 — High 3d · P3 — Normal 5d · P4 — Low 10d`.

---

## 2. Standardized Ticket Fields Across All Boards
- **Blueprint Reference:** Pages 5–6 (Section 7: Custom Fields & Property/Entity Dropdown), Pages 9–10 (Section 12: Ticket Template)
- **App Page:** `/board` → **+ New ticket** modal & Ticket Drawer (across **all** departments/pipelines: `Property Management`, `Acquisition Department`, and `General Operations`), plus `/admin` → **Pipelines** (`FieldBuilder`)
- **What to Verify:**
  1. Open **+ New ticket** on a General Operations pipeline **and** on a Property Management / Acquisition pipeline (e.g., `Leasing & Placement`, `Maintenance & Vendors`, `Cold Calling`).
  2. Confirm the standardized fields appear:
     - `Property Name` (dropdown with active properties + `Portfolio-Wide`, `Corporate / Administrative`, `Not Property-Specific`)
     - `Property Address` (auto-fills when selecting a Property that has an address)
     - `Entity / LLC` (dropdown)
     - `Priority` / tag dropdown & `Task Category` dropdown
     - `Task Description`, `Expected Deliverable`
     - `Estimated Cost`, `Actual Cost`, `Amount Involved` (Currency `$` inputs)
     - `External Contact`, `Contact / Provider`, `Waiting On`
     - `Next Follow-Up Date` (Date picker)
     - `Manager Approval Required` (`Yes` / `No`)
     - `Manager Review Status` (`Not Required`, `Pending Review`, `Approved`, `Revisions Required`, `Rejected / Reconsider`)
     - `Reason for Delay / Hold`, `Completion Summary`
  3. Open a ticket in the **Ticket Drawer** and confirm `Created`, `Last updated`, and `Completed` (when completed) dates display below `Due by`.
  4. In `/admin` → **Pipelines**, verify admins can add/edit `Currency ($)`, `Yes / No`, `Property Dropdown`, and `Entity / LLC Dropdown` fields.

---

## 3. Priority, SLA, Timeline & Managerial Review Rules
- **Blueprint Reference:** Page 6 (Sections 8–9: Priority Levels, SLA & Timeline Rules), Pages 6–7 (Section 10: Managerial Review System), Page 10 (Section 13: Operating Rules)
- **App Page:** `/board` → **+ New ticket**, Drag-and-Drop columns, and Ticket Drawer
- **What to Verify:**
  1. **Owner & Deadline Required:** In a General Operations pipeline, try creating a ticket without `Assigned To` or `Due by` → confirm an error toast blocks creation.
  2. **Waiting Stage Rule:** Drag or move a General Operations ticket to a waiting stage (e.g., `Awaiting Provider`) without `Next Follow-Up Date` or `Waiting On` → confirm an error toast blocks it; fill both and confirm it succeeds.
  3. **On Hold / Deadline Extension Rule:** Move a ticket to `On Hold` (or push `Due by` to a later date) without `Reason for Delay / Hold` → confirm an error toast blocks it; fill `Reason for Delay / Hold` and confirm it succeeds (and `On Hold` does **not** mark the ticket Completed).
  4. **Managerial Review & Completion Rule:**
     - Create/save a ticket with `Manager Approval Required = Yes`, move it to `Manager Review` → confirm `Manager Review Status` automatically becomes `Pending Review`.
     - Try clicking **Mark complete** before `Manager Review Status = Approved` or without `Completion Summary` → confirm it is blocked with a clear toast.
     - Set `Manager Review Status = Approved`, enter `Completion Summary`, and click **Mark complete** → confirm it moves to `Completed` and sets `Completed` date.

---

## 4. Note Upload, Text Extraction & Attachment Management
- **Blueprint Reference:** Page 5 (`Documentation / Attachments`, `Task Notes`), Page 10 (`Supporting Documents` & Operating Rule 8) + Custom Note Upload Requirement
- **App Page:** `/board` → Ticket Drawer (**Notes** & **Attachments**), and `/operations-dashboard` (**Overview & Saved Views** tab)
- **What to Verify:**
  1. **Typed Note:** Type a note and click **Add note** → confirm it appears and can be edited/deleted.
  2. **Extractable Note Upload (`.txt`, `.md`, `.csv`, `.docx`, text `.pdf`):**
     - Click **Upload note / file** and select a `.txt`, `.docx`, or text-based `.pdf`.
     - Confirm the text is extracted into a **Note** prefixed with `[Uploaded: <filename> — <stage>]` and can be **edited** and **deleted**.
  3. **Non-Extractable File Upload (`.png`, `.jpg`, `.xlsx`, scanned `.pdf`):**
     - Click **Upload note / file** and select an image (`.png` / `.jpg`).
     - Confirm it appears under **Attachments** (with file size, stage, and uploader).
     - Click **View** → confirm the inline preview modal opens with **Download** and **Close** buttons.
     - Click **Delete** → confirm the attachment is removed.
  4. **Dashboard Attachment Access:** Go to `/operations-dashboard` → **Overview & Saved Views** and confirm ticket attachments can also be viewed and deleted directly from the dashboard table.

---

## 5. Saved Views & Navigation Layout
- **Blueprint Reference:** Pages 10–11 (Section 14: Recommended Navigation Layout; Section 15: Suggested Saved Views & Filters)
- **App Page:** `/board` (top bar & **Saved Views** dropdown) and `/operations-dashboard`
- **What to Verify:**
  1. Confirm top navigation includes **Operations Overview**, **History**, **Directory**, and **Knowledge Base** (plus **Board** in the shared navbar).
  2. On `/board`, test the **Saved Views** dropdown:
     - `All Tickets`, `My Tasks`, `Overdue Tasks`, `Due Today`, `Due This Week`, `Critical & High Priority`, `Pending Review`, `Waiting on Third Parties`, `Tasks on Hold`, `No Recent Updates (>3d)`, `Completed This Month`, `Tasks by Employee`, and `Tasks by Property`.

---

## 6. Management Dashboards 1–5 & Monthly Review
- **Blueprint Reference:** Pages 7–9 (Section 11: Dashboards 1–5), Pages 11–12 (Section 16: Monthly Management Review)
- **App Page:** `/operations-dashboard` (**Operations Overview** link in top bar)
- **What to Verify:**
  1. **Overview & Saved Views (Dashboard 1):** Confirm KPIs (`Total Active Tasks`, `Overdue Tasks`, `Due Today`, `Pending Manager Review`, `Critical / High Priority`, `Completed This Month`) and cross-pipeline Saved Views filter work.
  2. **Employee Performance (Dashboard 2):** Confirm per-employee metrics (`Assigned`, `Active`, `Completed`, `Overdue`, `Completion %`, `On-Time %`, `Avg Days`, `Pending Review`, `Update Compliance`, `Reopened`) render.
  3. **Portfolio Financials (Dashboard 3):**
     - Select a month (`YYYY-MM`).
     - As an Admin or Team Lead, submit an entry in **Add / Update Monthly Property Financial Entry**.
     - Confirm all KPIs (`Total Monthly Rental Income`, `Total Operating Expenses`, `Net Operating Cash Flow`, `Portfolio Cash Flow`, `Outstanding Obligations`, `Total Portfolio Cash Position`, `Vacancy-Related Lost Income`, expense breakdowns) and the `Cash Flow Per Property` table update immediately.
  4. **Compliance & Deadlines (Dashboard 4):** Confirm 30/60-day deadlines, overdue compliance, tax liens, POS/compliance issues, municipal apps, insurance expirations, and property tax deadlines render.
  5. **Pipeline Workload (Dashboard 5):** Confirm `Open`, `Waiting / Pending`, `In Review`, `Overdue`, and `Completed` counts across all 5 General Operations pipelines.
  6. **Monthly Review (§16):** Confirm the 4 summary cards (`Task Performance`, `Portfolio Financial Performance`, `Compliance & Risk`, `Financing & Banking`) reflect the live numbers.

