import express from "express";
import request from "supertest";
import prisma from "../../src/utils/prisma";
import operationsDashboardRouter from "../../src/api/client/operations-dashboard";

jest.mock("../../src/utils/prisma", () => ({
  __esModule: true,
  default: {
    pipeline: { findMany: jest.fn() },
    ticket: { findMany: jest.fn() },
    propertyFinancialRecord: { findMany: jest.fn(), upsert: jest.fn() },
  },
}));

const mockPipelineFindMany = prisma.pipeline.findMany as unknown as jest.Mock;
const mockTicketFindMany = prisma.ticket.findMany as unknown as jest.Mock;
const mockFinancialFindMany = prisma.propertyFinancialRecord.findMany as unknown as jest.Mock;
const mockFinancialUpsert = prisma.propertyFinancialRecord.upsert as unknown as jest.Mock;

function buildApp(role: "admin" | "staff" = "admin") {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    (req as any).user = { id: "u1", display_name: "Test User", role };
    next();
  });
  app.use("/ops", operationsDashboardRouter);
  return app;
}

describe("Operations Dashboard API", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockPipelineFindMany.mockResolvedValue([
      { id: "utilities", code: "01", label: "01 — Utilities & Service Accounts", stages: ["New Request", "Awaiting Provider", "Manager Review", "Completed", "On Hold"] },
    ]);
    const now = new Date();
    const yesterday = new Date(now.getTime() - 2 * 86400000);
    mockTicketFindMany.mockResolvedValue([
      {
        id: "t1",
        title: "Water account",
        pipeline_id: "utilities",
        stage_index: 1,
        assigned_to: "Alice",
        property: "Maplewood",
        tag: "P1 — Critical",
        due_date: yesterday,
        created_at: yesterday,
        last_updated_at: now,
        stage_entered_at: yesterday,
        completed_at: null,
        manager_review_status: "Not Required",
        reopened_count: 0,
        fields: { actual_cost: 150 },
        attachments: [],
      },
      {
        id: "t2",
        title: "Gas setup",
        pipeline_id: "utilities",
        stage_index: 3,
        assigned_to: "Alice",
        property: "Oak St",
        tag: "P3 — Normal",
        due_date: now,
        created_at: yesterday,
        last_updated_at: now,
        stage_entered_at: now,
        completed_at: now,
        manager_review_status: "Approved",
        reopened_count: 0,
        fields: {},
        attachments: [],
      },
    ]);
  });

  it("returns overview metrics (Dashboard 1) and pipeline workload (Dashboard 5)", async () => {
    const app = buildApp("admin");
    const ov = await request(app).get("/ops/overview");
    expect(ov.status).toBe(200);
    expect(ov.body.metrics.totalActiveTasks).toBe(1);
    expect(ov.body.metrics.overdueTasks).toBe(1);
    expect(ov.body.metrics.criticalHighPriority).toBe(1);
    expect(ov.body.metrics.completedThisMonth).toBe(1);

    const wl = await request(app).get("/ops/pipeline-workload");
    expect(wl.status).toBe(200);
    expect(wl.body.workload[0]).toMatchObject({
      id: "utilities",
      open: 1,
      waitingOrPending: 1,
      overdue: 1,
      completed: 1,
    });
  });

  it("returns employee performance metrics (Dashboard 2)", async () => {
    const app = buildApp("admin");
    const res = await request(app).get("/ops/employee-performance");
    expect(res.status).toBe(200);
    expect(res.body.employees[0]).toMatchObject({
      employee: "Alice",
      tasksAssigned: 2,
      activeTasks: 1,
      tasksCompleted: 1,
      completionRate: 50,
    });
  });

  it("computes financial overview (Dashboard 3) and restricts POST to admin/team_lead", async () => {
    mockFinancialFindMany.mockResolvedValue([
      {
        id: "f1",
        month: "2026-12",
        property_name: "Maplewood",
        rental_income: 10000,
        utility_expenses: 500,
        tax_expenses: 800,
        insurance_expenses: 400,
        loan_debt_payments: 3000,
        repairs_maintenance: 300,
        other_operating_expenses: 0,
        vacancy_lost_income: 500,
        outstanding_obligations: 1200,
        cash_position: 25000,
        notes: null,
      },
    ]);

    const staffRes = await request(buildApp("staff"))
      .post("/ops/financial-overview")
      .send({ month: "2026-12", property_name: "Maplewood", rental_income: 10000 });
    expect(staffRes.status).toBe(403);

    mockFinancialUpsert.mockResolvedValue({ id: "f1", month: "2026-12", property_name: "Maplewood" });
    const adminPost = await request(buildApp("admin"))
      .post("/ops/financial-overview")
      .send({ month: "2026-12", property_name: "Maplewood", rental_income: 10000 });
    expect(adminPost.status).toBe(201);

    const adminGet = await request(buildApp("admin")).get("/ops/financial-overview?month=2026-12");
    expect(adminGet.status).toBe(200);
    expect(adminGet.body.metrics.totalMonthlyRentalIncome).toBe(10000);
    expect(adminGet.body.metrics.totalMonthlyOperatingExpenses).toBe(2000);
    expect(adminGet.body.metrics.netOperatingCashFlow).toBe(8000);
    expect(adminGet.body.metrics.portfolioCashFlow).toBe(5000);
  });
});

