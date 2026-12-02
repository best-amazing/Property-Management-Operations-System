import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { PIPELINE_CATEGORY_FIELDS, PIPELINE_TAG_FIELDS } from "./seedData";

const prisma = new PrismaClient();

// Default ticket-form content mirrors the reference design: Property, Unit, the
// pipeline's tag (priority), and its category dropdown. All of these are
// admin-editable ticket_fields, so an admin can remove or relabel any of them.
function catSelect(id: keyof typeof PIPELINE_CATEGORY_FIELDS) {
  const cf = PIPELINE_CATEGORY_FIELDS[id];
  return { key: "category", label: cf.label, type: "select" as const, options: cf.options };
}
function tagSelect(id: keyof typeof PIPELINE_TAG_FIELDS) {
  const tf = PIPELINE_TAG_FIELDS[id];
  return { key: "tag", label: tf.label, type: "select" as const, options: tf.options };
}

const COMMON_BLUEPRINT_FIELDS = [
  { key: "property_address", label: "Property Address", type: "text", required: false },
  { key: "entity", label: "Entity / LLC", type: "entity_select", required: false, options: ["AB Investment Group LLC", "Portfolio-Wide", "Corporate / Administrative"] },
  { key: "task_description", label: "Task Description", type: "textarea", required: false },
  { key: "expected_deliverable", label: "Expected Deliverable", type: "text", required: false },
  { key: "estimated_cost", label: "Estimated Cost", type: "currency", required: false },
  { key: "actual_cost", label: "Actual Cost", type: "currency", required: false },
  { key: "amount_involved", label: "Amount Involved", type: "currency", required: false },
  { key: "external_contact", label: "External Contact", type: "text", required: false },
  { key: "contact_provider", label: "Contact / Provider", type: "text", required: false },
  { key: "waiting_on", label: "Waiting On", type: "text", required: false },
  { key: "next_follow_up_date", label: "Next Follow-Up Date", type: "date", required: false },
  { key: "manager_approval_required", label: "Manager Approval Required", type: "yes_no", required: false },
  { key: "manager_review_status", label: "Manager Review Status", type: "select", required: false, options: ["Not Required", "Pending Review", "Approved", "Revisions Required", "Rejected / Reconsider"] },
  { key: "reason_for_delay", label: "Reason for Delay / Hold", type: "textarea", required: false },
  { key: "completion_summary", label: "Completion Summary", type: "textarea", required: false },
];

async function main() {
  console.log("🌱 Starting PMOS seed...");

  // ── 1. Departments ─────────────────────────────────────────
  const departmentsData = [
    "General Operations",
    "Acquisition Department",
    "Property Management"
  ];
  
  const departmentMap: Record<string, string> = {};
  for (const d of departmentsData) {
    const created = await prisma.department.upsert({
      where: { name: d },
      update: {},
      create: { name: d },
    });
    departmentMap[d] = created.id;
    console.log(`  ✓ Department: ${d}`);
  }

  // ── 2. Pipelines ──────────────────────────────────────────
  const pipelinesData = [
    {
      id: "leasing",
      label: "Leasing & Placement", code: "A",
      stages: ["New Lead","Contacted","Showing","Applied","Screening","Approved","Lease Sent","Signed & Paid","Moved In"],
      tag_field: { label: "Lead Temp", options: [
        { name: "Hot",  swatch: "Amber", slaDays: 2 },
        { name: "Warm", swatch: "Pine",  slaDays: 4 },
        { name: "Cold", swatch: "Slate", slaDays: 7 },
      ]},
      category_field: PIPELINE_CATEGORY_FIELDS.leasing,
      default_checklist: ["ID collected","Pay stubs / bank statements","Rental history checked","Background check run"],
      department_id: departmentMap["Property Management"],
      created_by: "admin",
      ticket_fields: [
        { key: "property", label: "Property Name", type: "property_select", required: true },
        { key: "unit", label: "Unit", type: "text" },
        tagSelect("leasing"),
        catSelect("leasing"),
        ...COMMON_BLUEPRINT_FIELDS,
      ],
    },
    {
      id: "maintenance",
      label: "Maintenance & Vendors", code: "C",
      stages: ["Reported","Triaged","Vendor Assigned","Confirmed","Scheduled","In Progress","Invoice Pending","Closed"],
      tag_field: { label: "Urgency", options: [
        { name: "Emergency", swatch: "Rust",  slaDays: 1 },
        { name: "Urgent",    swatch: "Amber", slaDays: 2 },
        { name: "Routine",   swatch: "Pine",  slaDays: 7 },
      ]},
      category_field: PIPELINE_CATEGORY_FIELDS.maintenance,
      default_checklist: ["Photos before","Photos after","Invoice uploaded","Tenant notified"],
      department_id: departmentMap["Property Management"],
      created_by: "admin",
      ticket_fields: [
        { key: "property", label: "Property Name", type: "property_select" },
        { key: "unit", label: "Unit", type: "text" },
        tagSelect("maintenance"),
        catSelect("maintenance"),
        ...COMMON_BLUEPRINT_FIELDS,
      ],
    },
    {
      id: "turns",
      label: "Unit Turns", code: "D",
      stages: ["Notice Received","Walkthrough","Scope Defined","Vendor Work","Touch-ups","Turn Complete","Re-Leased"],
      tag_field: { label: "Priority", options: [
        { name: "Rush",     swatch: "Amber", slaDays: 3 },
        { name: "Standard", swatch: "Pine",  slaDays: 7 },
      ]},
      default_checklist: ["Smoke detectors tested","All lights functioning","Plumbing leak-free","Doors/locks tested","Deep clean complete","Marketing photos taken"],
      department_id: departmentMap["Property Management"],
      created_by: "admin",
      category_field: PIPELINE_CATEGORY_FIELDS.turns,
      ticket_fields: [
        { key: "property", label: "Property Name", type: "property_select" },
        { key: "unit", label: "Unit", type: "text" },
        tagSelect("turns"),
        catSelect("turns"),
        ...COMMON_BLUEPRINT_FIELDS,
      ],
    },
    {
      id: "escalation",
      label: "Escalation & Legal", code: "E",
      stages: ["Logged","Verifying","Verbal Warning","Written Notice","Cure or Quit","Eviction Filed","Resolved"],
      tag_field: { label: "Severity", options: [
        { name: "Severe",   swatch: "Rust",  slaDays: 2  },
        { name: "Moderate", swatch: "Amber", slaDays: 5  },
        { name: "Minor",    swatch: "Slate", slaDays: 10 },
      ]},
      default_checklist: ["Complaint documented","Facts verified (photos / witness / vendor report)","Notice delivered in writing"],
      department_id: departmentMap["Property Management"],
      created_by: "admin",
      category_field: PIPELINE_CATEGORY_FIELDS.escalation,
      ticket_fields: [
        { key: "property", label: "Property Name", type: "property_select" },
        { key: "unit", label: "Unit", type: "text" },
        tagSelect("escalation"),
        catSelect("escalation"),
        ...COMMON_BLUEPRINT_FIELDS,
      ],
    },
    {
      id: "cold_calling",
      label: "Cold Calling", code: "F",
      stages: ["List Built","Dialing","Interested","Negotiating","Under Contract","Closed"],
      tag_field: { label: "Motivation", options: [
        { name: "High",   swatch: "Rust",  slaDays: 2  },
        { name: "Medium", swatch: "Amber", slaDays: 5  },
        { name: "Low",    swatch: "Slate", slaDays: 10 },
      ]},
      default_checklist: ["Owner verified","Property valued","Offer sent"],
      department_id: departmentMap["Acquisition Department"],
      created_by: "admin",
      ticket_fields: [
        { key: "property", label: "Property Name", type: "property_select" },
        tagSelect("cold_calling"),
        ...COMMON_BLUEPRINT_FIELDS,
      ],
    },
    ...([
      {
        id: "utilities",
        label: "01 — Utilities & Service Accounts",
        code: "01",
        stages: [
          "New Request",
          "Account Verification",
          "Action in Progress",
          "Awaiting Provider",
          "Payment / Confirmation Pending",
          "Manager Review",
          "Completed",
          "On Hold",
        ],
      },
      {
        id: "financial_ops",
        label: "02 — Financial Operations & Cash Flow",
        code: "02",
        stages: [
          "New Financial Task",
          "Data Collection",
          "Processing / Reconciliation",
          "Awaiting Payment / Third Party",
          "Financial Review",
          "Manager Review",
          "Completed",
          "On Hold",
        ],
      },
      {
        id: "taxes_compliance",
        label: "03 — Taxes, Compliance & Legal",
        code: "03",
        stages: [
          "New Compliance Task",
          "Requirements Verification",
          "Documentation / Application",
          "Awaiting Municipality / Agency",
          "Correction / Resolution in Progress",
          "Manager Review",
          "Resolved / Completed",
          "On Hold",
        ],
      },
      {
        id: "financing_banking",
        label: "04 — Financing, Banking & Insurance",
        code: "04",
        stages: [
          "New Request",
          "Institution / Provider Contact",
          "Requirements & Documents",
          "Submitted / Under Review",
          "Awaiting Institution",
          "Terms / Approval Review",
          "Execution / Closing",
          "Completed",
          "On Hold",
        ],
      },
      {
        id: "general_admin",
        label: "05 — General Admin & Special Projects",
        code: "05",
        stages: [
          "New Assignment",
          "Planning / Research",
          "In Progress",
          "Awaiting Input",
          "Submission / Review",
          "Manager Review",
          "Revision Requested",
          "Completed",
          "On Hold",
        ],
      },
    ] as const).map((gp) => ({
      id: gp.id,
      label: gp.label,
      code: gp.code,
      stages: [...gp.stages],
      tag_field: {
        label: "Priority",
        options: [
          { name: "P1 — Critical", swatch: "Rust",  slaDays: 1 },
          { name: "P2 — High",     swatch: "Amber", slaDays: 3 },
          { name: "P3 — Normal",   swatch: "Pine",  slaDays: 5 },
          { name: "P4 — Low",      swatch: "Slate", slaDays: 10 },
        ],
      },
      category_field: PIPELINE_CATEGORY_FIELDS[gp.id],
      default_checklist: [
        "Owner & delivery deadline assigned",
        "Supporting documentation attached",
        "Outcome & completion summary documented",
      ],
      department_id: departmentMap["General Operations"],
      created_by: "admin",
      ticket_fields: [
        { key: "property", label: "Property Name", type: "property_select", required: false },
        { ...tagSelect(gp.id as keyof typeof PIPELINE_TAG_FIELDS), required: true },
        { ...catSelect(gp.id as keyof typeof PIPELINE_CATEGORY_FIELDS), required: true },
        ...COMMON_BLUEPRINT_FIELDS.map(f =>
          f.key === "manager_approval_required" || f.key === "manager_review_status"
            ? { ...f, required: true }
            : f
        ),
      ],
    }))
  ];

  for (const p of pipelinesData) {
    await prisma.pipeline.upsert({
      where: { id: p.id },
      update: { department_id: p.department_id, ticket_fields: p.ticket_fields, category_field: p.category_field },
      create: p,
    });
    console.log(`  ✓ Pipeline: ${p.label}`);
  }

  // ── 3. Staff Types ────────────────────────────────────────
  const pmStaffType = await prisma.staffType.upsert({
    where: { name: "Property Management Staff" },
    update: {},
    create: {
      name: "Property Management Staff",
      permissions: ["view", "create", "edit", "comment", "change_status"],
      allowed_departments: [departmentMap["Property Management"]],
      allowed_pipelines: ["leasing", "maintenance", "turns", "escalation"],
    },
  });
  console.log(`  ✓ Staff Type: ${pmStaffType.name}`);
  
  const acqStaffType = await prisma.staffType.upsert({
    where: { name: "Acquisition Staff" },
    update: {},
    create: {
      name: "Acquisition Staff",
      permissions: ["view", "create", "edit", "comment", "change_status"],
      allowed_departments: [departmentMap["Acquisition Department"]],
      allowed_pipelines: ["cold_calling"],
    },
  });
  console.log(`  ✓ Staff Type: ${acqStaffType.name}`);

  // ── 4. Users ──────────────────────────────────────────────
  const adminPassword = "TeamA@2026";
  const usersData = [
    { username: "amazingpropertiesusa1@gmail.com",  display_name: "admin", password: adminPassword,  role: "admin", staff_type_id: null },
    { username: "priya",  display_name: "Priya Shah",  password: "priya123",  role: "staff", staff_type_id: pmStaffType.id },
    { username: "jordan", display_name: "Jordan Lee",  password: "jordan123", role: "staff", staff_type_id: pmStaffType.id },
    { username: "hunter", display_name: "Hunter Blake", password: "hunter123", role: "staff", staff_type_id: acqStaffType.id },
    { username: "ephraimedy@gmail.com", display_name: "Ephraim Admin", password: "Ed1d1ongeph@", role: "admin", staff_type_id: null },
    { username: "saintsidus@gmail.com", display_name: "Saintsidus Admin", password: "Ed1d1ongeph@", role: "admin", staff_type_id: null },
    { username: "jeffephraim8@gmail.com", display_name: "Jeff Acq", password: "Ed1d1ongeph@", role: "staff", staff_type_id: acqStaffType.id },
  ];

  for (const u of usersData) {
    const existing = await prisma.user.findUnique({ where: { username: u.username } });
    if (!existing) {
      const hash = await bcrypt.hash(u.password, 10);
      await prisma.user.create({
        data: {
          username: u.username,
          display_name: u.display_name,
          password_hash: hash,
          role: u.role,
          staff_type_id: u.staff_type_id,
        },
      });
      console.log(`  ✓ User created: ${u.username} (${u.role})`);
    } else {
      // Non-destructive: never overwrite an existing user's password, role, or
      // staff type. Only sync the display name.
      if (existing.display_name !== u.display_name) {
        await prisma.user.update({ where: { username: u.username }, data: { display_name: u.display_name } });
      }
      console.log(`  - User exists, keeping credentials: ${u.username}`);
    }
  }

  // ── 5. Teams ──────────────────────────────────────────────
  const adminUser = await prisma.user.findUnique({ where: { username: "amazingpropertiesusa1@gmail.com" }});
  const team = await prisma.team.upsert({
    where: { name: "Alpha Team" },
    update: {},
    create: {
      name: "Alpha Team",
      lead_id: adminUser?.id,
    },
  });
  console.log(`  ✓ Team: ${team.name}`);

  // Assign PM staff to team — only those not already on a team (non-destructive).
  await prisma.user.updateMany({
    where: { role: "staff", staff_type_id: pmStaffType.id, team_id: null },
    data: { team_id: team.id }
  });

  // ── 6. Sample Tickets ─────────────────────────────────────
  const ticketsData = [
    {
      pipeline_id: "leasing", stage_index: 2,
      title: "Maplewood #4B — Sarah Chen", property: "Maplewood Apartments", unit: "4B",
      tag: "Hot", assigned_to: "Priya Shah", team_id: team.id,
      fields: { category: "Zillow" },
      checklist: [
        { label: "ID collected", done: false },
        { label: "Pay stubs / bank statements", done: false },
        { label: "Rental history checked", done: false },
        { label: "Background check run", done: false },
      ],
      history: [{ stageIndex: 2, stageName: "Showing", enteredAt: new Date(Date.now() - 86400000).toISOString() }],
    },
    {
      pipeline_id: "leasing", stage_index: 0,
      title: "Oak St #1 — Marcus Webb", property: "Oak Street Duplex", unit: "1",
      tag: "Warm", assigned_to: "Jordan Lee", team_id: team.id,
      fields: { category: "Referral" },
      checklist: [
        { label: "ID collected", done: false },
        { label: "Pay stubs / bank statements", done: false },
        { label: "Rental history checked", done: false },
        { label: "Background check run", done: false },
      ],
      history: [],
    },
    {
      pipeline_id: "maintenance", stage_index: 2,
      title: "Maplewood #4B — No heat", property: "Maplewood Apartments", unit: "4B",
      tag: "Emergency", assigned_to: "Vendor: ColdStar HVAC", team_id: team.id,
      fields: { category: "HVAC" },
      checklist: [
        { label: "Photos before", done: false },
        { label: "Photos after", done: false },
        { label: "Invoice uploaded", done: false },
        { label: "Tenant notified", done: false },
      ],
      history: [],
    },
    {
      pipeline_id: "turns", stage_index: 3,
      title: "Maplewood #9C — Move-out turn", property: "Maplewood Apartments", unit: "9C",
      tag: "Standard", assigned_to: "Jordan Lee", team_id: team.id,
      fields: { category: "Standard Turn" },
      checklist: [
        { label: "Smoke detectors tested", done: false },
        { label: "All lights functioning", done: false },
        { label: "Plumbing leak-free", done: false },
        { label: "Doors/locks tested", done: false },
        { label: "Deep clean complete", done: false },
        { label: "Marketing photos taken", done: false },
      ],
      history: [],
    },
    {
      pipeline_id: "escalation", stage_index: 0,
      title: "Oak St #2 — Late rent, 2nd month", property: "Oak Street Duplex", unit: "2",
      tag: "Severe", assigned_to: "admin", team_id: team.id,
      fields: { category: "Non-payment" },
      checklist: [
        { label: "Complaint documented", done: false },
        { label: "Facts verified (photos / witness / vendor report)", done: false },
        { label: "Notice delivered in writing", done: false },
      ],
      history: [],
    },
    {
      pipeline_id: "cold_calling", stage_index: 0,
      title: "123 Main St - Distressed Seller", property: "123 Main St", unit: "",
      tag: "High", assigned_to: "Hunter Blake", team_id: null,
      checklist: [
        { label: "Owner verified", done: false },
        { label: "Property valued", done: false },
        { label: "Offer sent", done: false },
      ],
      history: [],
    }
  ];

  for (const t of ticketsData) {
    const tData = t as any;
    const existing = await prisma.ticket.findFirst({ where: { title: t.title } });
    if (!existing) {
      await prisma.ticket.create({ data: tData });
    } else {
      // Non-destructive: only fill in a category chip if the ticket doesn't have
      // one yet — never overwrite existing custom field values.
      const pre = (existing.fields as Record<string, any>) ?? {};
      const wantCategory = (tData.fields as Record<string, any> | undefined)?.category;
      if (wantCategory !== undefined && pre["category"] === undefined) {
        await prisma.ticket.update({ where: { id: existing.id }, data: { fields: { ...pre, category: wantCategory } } });
        console.log(`  - Ticket exists, added category: ${t.title}`);
      } else {
        console.log(`  - Ticket already exists, skipped: ${t.title}`);
      }
    }
  }

  console.log("\n✅ Seed complete!\n");
  console.log("Admin password: TeamA@2026");
  console.log("  staff passwords: priya123, jordan123, hunter123");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
