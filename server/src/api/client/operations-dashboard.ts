import { Router } from "express";
import prisma from "../../utils/prisma";

const router = Router();

const WAITING_STAGES = new Set([
  "awaiting provider",
  "awaiting institution",
  "awaiting input",
  "awaiting municipality / agency",
  "awaiting payment / third party",
  "payment / confirmation pending",
]);

function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function addDays(d: Date, days: number): Date {
  const next = new Date(d);
  next.setDate(next.getDate() + days);
  return next;
}

function subtractBusinessDays(from: Date, businessDays: number): Date {
  const cur = new Date(from);
  let remaining = businessDays;
  while (remaining > 0) {
    cur.setDate(cur.getDate() - 1);
    if (cur.getDay() !== 0 && cur.getDay() !== 6) remaining--;
  }
  return cur;
}

async function loadGeneralOpsData() {
  const pipelines = await prisma.pipeline.findMany({
    where: { department: { name: "General Operations" } },
    orderBy: { code: "asc" },
  });

  const pipelineIds = pipelines.map((p) => p.id);
  const pipelineMap = new Map(pipelines.map((p) => [p.id, p]));

  const tickets = pipelineIds.length
    ? await prisma.ticket.findMany({
        where: { pipeline_id: { in: pipelineIds } },
        include: {
          attachments: {
            select: {
              id: true,
              file_name: true,
              mime_type: true,
              size: true,
              stage_index: true,
              uploaded_by: true,
              created_at: true,
            },
          },
        },
        orderBy: { due_date: "asc" },
      })
    : [];

  return { pipelines, pipelineMap, tickets };
}

function stageName(pipeline: any, stageIndex: number): string {
  const stages = (pipeline?.stages as string[] | undefined) ?? [];
  return stages[stageIndex] ?? `Stage ${stageIndex + 1}`;
}

function isTicketOverdue(t: any, todayStart: Date): boolean {
  return Boolean(!t.completed_at && t.due_date && new Date(t.due_date) < todayStart);
}

function isCriticalOrHigh(t: any): boolean {
  if (t.completed_at) return false;
  const tag = String(t.tag ?? "").toLowerCase();
  return tag.startsWith("p1") || tag.startsWith("p2");
}

function isPendingReview(t: any, pipeline: any): boolean {
  if (t.completed_at) return false;
  const sName = stageName(pipeline, t.stage_index).trim().toLowerCase();
  return t.manager_review_status === "Pending Review" || sName === "manager review";
}

// GET /api/v1/client/operations-dashboard/overview (Dashboard 1)
router.get("/overview", async (_req, res) => {
  try {
    const { pipelineMap, tickets } = await loadGeneralOpsData();
    const now = new Date();
    const todayStart = startOfDay(now);
    const tomorrowStart = addDays(todayStart, 1);

    const openTickets = tickets.filter((t) => !t.completed_at);
    const totalActiveTasks = openTickets.length;
    const overdueTasks = openTickets.filter((t) => isTicketOverdue(t, todayStart)).length;
    const dueToday = openTickets.filter((t) => {
      if (!t.due_date) return false;
      const d = new Date(t.due_date);
      return d >= todayStart && d < tomorrowStart;
    }).length;
    const pendingManagerReview = openTickets.filter((t) =>
      isPendingReview(t, pipelineMap.get(t.pipeline_id))
    ).length;
    const criticalHighPriority = openTickets.filter((t) => isCriticalOrHigh(t)).length;
    const completedThisMonth = tickets.filter((t) => {
      if (!t.completed_at) return false;
      const c = new Date(t.completed_at);
      return c.getMonth() === now.getMonth() && c.getFullYear() === now.getFullYear();
    }).length;

    const tasks = tickets.map((t) => {
      const p = pipelineMap.get(t.pipeline_id);
      return {
        id: t.id,
        title: t.title,
        pipeline_id: t.pipeline_id,
        pipeline_label: p?.label ?? t.pipeline_id,
        stage_index: t.stage_index,
        stage_name: stageName(p, t.stage_index),
        assigned_to: t.assigned_to,
        property: t.property,
        tag: t.tag,
        due_date: t.due_date,
        last_updated_at: t.last_updated_at,
        completed_at: t.completed_at,
        manager_review_status: t.manager_review_status,
        fields: t.fields,
        attachments: t.attachments,
      };
    });

    res.json({
      metrics: {
        totalActiveTasks,
        overdueTasks,
        dueToday,
        pendingManagerReview,
        criticalHighPriority,
        completedThisMonth,
      },
      tasks,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/v1/client/operations-dashboard/employee-performance (Dashboard 2)
router.get("/employee-performance", async (_req, res) => {
  try {
    const { pipelineMap, tickets } = await loadGeneralOpsData();
    const now = new Date();
    const todayStart = startOfDay(now);
    const staleCutoff = subtractBusinessDays(now, 3);

    const byEmployee = new Map<string, any[]>();
    for (const t of tickets) {
      const key = t.assigned_to?.trim() || "Unassigned";
      const list = byEmployee.get(key) ?? [];
      list.push(t);
      byEmployee.set(key, list);
    }

    const employees = Array.from(byEmployee.entries())
      .map(([employee, list]) => {
        const tasksAssigned = list.length;
        const active = list.filter((t) => !t.completed_at);
        const completed = list.filter((t) => Boolean(t.completed_at));
        const overdueTasks = active.filter((t) => isTicketOverdue(t, todayStart)).length;
        const pendingReview = active.filter((t) =>
          isPendingReview(t, pipelineMap.get(t.pipeline_id))
        ).length;

        const completedOnTime = completed.filter(
          (t) => !t.due_date || new Date(t.completed_at!) <= addDays(startOfDay(new Date(t.due_date)), 1)
        ).length;

        const avgCompletionDays = completed.length
          ? Math.round(
              (completed.reduce(
                (sum, t) =>
                  sum +
                  (new Date(t.completed_at!).getTime() - new Date(t.created_at).getTime()) /
                    (1000 * 60 * 60 * 24),
                0
              ) /
                completed.length) *
                10
            ) / 10
          : 0;

        const compliantActive = active.filter(
          (t) => new Date(t.last_updated_at || t.stage_entered_at) >= staleCutoff
        ).length;

        const reopenedTasks = list.reduce((sum, t) => sum + (t.reopened_count ?? 0), 0);

        return {
          employee,
          tasksAssigned,
          activeTasks: active.length,
          tasksCompleted: completed.length,
          overdueTasks,
          completionRate: tasksAssigned ? Math.round((completed.length / tasksAssigned) * 100) : 0,
          onTimeCompletionRate: completed.length
            ? Math.round((completedOnTime / completed.length) * 100)
            : 0,
          avgCompletionDays,
          pendingTasks: active.length,
          pendingReview,
          taskUpdatesComplianceRate: active.length
            ? Math.round((compliantActive / active.length) * 100)
            : 100,
          reopenedTasks,
        };
      })
      .sort((a, b) => b.tasksAssigned - a.tasksAssigned);

    res.json({ employees });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/v1/client/operations-dashboard/compliance-deadlines (Dashboard 4)
router.get("/compliance-deadlines", async (_req, res) => {
  try {
    const { pipelineMap, tickets } = await loadGeneralOpsData();
    const now = new Date();
    const todayStart = startOfDay(now);
    const in30Days = addDays(todayStart, 30);
    const in60Days = addDays(todayStart, 60);

    const openTickets = tickets.filter((t) => !t.completed_at);
    const categoryOf = (t: any) => String((t.fields as any)?.category ?? "").toLowerCase();

    const upcoming30Days = openTickets.filter(
      (t) => t.due_date && new Date(t.due_date) >= todayStart && new Date(t.due_date) <= in30Days
    ).length;

    const upcoming60Days = openTickets.filter(
      (t) => t.due_date && new Date(t.due_date) >= todayStart && new Date(t.due_date) <= in60Days
    ).length;

    const complianceOpen = openTickets.filter((t) => t.pipeline_id === "taxes_compliance");
    const overdueComplianceTasks = complianceOpen.filter((t) => isTicketOverdue(t, todayStart)).length;
    const openTaxLiens = complianceOpen.filter((t) => categoryOf(t).includes("tax lien")).length;
    const openPosComplianceIssues = complianceOpen.filter(
      (t) =>
        categoryOf(t).includes("pos") ||
        categoryOf(t).includes("compliance") ||
        categoryOf(t).includes("violation")
    ).length;
    const pendingMunicipalApplications = complianceOpen.filter((t) => {
      const sName = stageName(pipelineMap.get(t.pipeline_id), t.stage_index).toLowerCase();
      return (
        sName.includes("municipality") ||
        categoryOf(t).includes("permit") ||
        categoryOf(t).includes("licensing")
      );
    }).length;
    const insuranceExpirations = openTickets.filter(
      (t) => t.pipeline_id === "financing_banking" && categoryOf(t).includes("insurance")
    ).length;
    const propertyTaxDeadlines = complianceOpen.filter((t) =>
      categoryOf(t).includes("property tax")
    ).length;

    const upcomingItems = openTickets
      .filter((t) => t.due_date && new Date(t.due_date) <= in60Days)
      .map((t) => {
        const p = pipelineMap.get(t.pipeline_id);
        return {
          id: t.id,
          title: t.title,
          pipeline_label: p?.label ?? t.pipeline_id,
          stage_name: stageName(p, t.stage_index),
          property: t.property,
          assigned_to: t.assigned_to,
          tag: t.tag,
          due_date: t.due_date,
          overdue: isTicketOverdue(t, todayStart),
        };
      });

    res.json({
      metrics: {
        upcoming30Days,
        upcoming60Days,
        overdueComplianceTasks,
        openTaxLiens,
        openPosComplianceIssues,
        pendingMunicipalApplications,
        insuranceExpirations,
        propertyTaxDeadlines,
      },
      upcomingItems,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/v1/client/operations-dashboard/pipeline-workload (Dashboard 5)
router.get("/pipeline-workload", async (_req, res) => {
  try {
    const { pipelines, tickets } = await loadGeneralOpsData();
    const todayStart = startOfDay(new Date());

    const workload = pipelines.map((p) => {
      const pTickets = tickets.filter((t) => t.pipeline_id === p.id);
      const openTickets = pTickets.filter((t) => !t.completed_at);
      const completed = pTickets.filter((t) => Boolean(t.completed_at)).length;
      const overdue = openTickets.filter((t) => isTicketOverdue(t, todayStart)).length;
      const waitingOrPending = openTickets.filter((t) =>
        WAITING_STAGES.has(stageName(p, t.stage_index).trim().toLowerCase())
      ).length;
      const inReview = openTickets.filter((t) => isPendingReview(t, p)).length;

      return {
        id: p.id,
        code: p.code,
        label: p.label,
        open: openTickets.length,
        waitingOrPending,
        inReview,
        overdue,
        completed,
      };
    });

    res.json({ workload });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

function currentMonthKey(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

function summarizeMonthRecords(records: any[]) {
  const totalMonthlyRentalIncome = records.reduce((s, r) => s + (r.rental_income || 0), 0);
  const utilityExpenses = records.reduce((s, r) => s + (r.utility_expenses || 0), 0);
  const taxExpenses = records.reduce((s, r) => s + (r.tax_expenses || 0), 0);
  const insuranceExpenses = records.reduce((s, r) => s + (r.insurance_expenses || 0), 0);
  const loanDebtPayments = records.reduce((s, r) => s + (r.loan_debt_payments || 0), 0);
  const repairsMaintenanceExpenses = records.reduce((s, r) => s + (r.repairs_maintenance || 0), 0);
  const otherOperatingExpenses = records.reduce((s, r) => s + (r.other_operating_expenses || 0), 0);
  const vacancyRelatedLostIncome = records.reduce((s, r) => s + (r.vacancy_lost_income || 0), 0);
  const outstandingPropertyObligations = records.reduce((s, r) => s + (r.outstanding_obligations || 0), 0);
  const totalPortfolioCashPosition = records.reduce((s, r) => s + (r.cash_position || 0), 0);

  const totalMonthlyOperatingExpenses =
    utilityExpenses +
    taxExpenses +
    insuranceExpenses +
    repairsMaintenanceExpenses +
    otherOperatingExpenses;

  const netOperatingCashFlow = totalMonthlyRentalIncome - totalMonthlyOperatingExpenses;
  const portfolioCashFlow = netOperatingCashFlow - loanDebtPayments;

  return {
    totalMonthlyRentalIncome,
    totalMonthlyOperatingExpenses,
    netOperatingCashFlow,
    portfolioCashFlow,
    outstandingPropertyObligations,
    utilityExpenses,
    taxExpenses,
    insuranceExpenses,
    loanDebtPayments,
    repairsMaintenanceExpenses,
    vacancyRelatedLostIncome,
    totalPortfolioCashPosition,
  };
}

// GET /api/v1/client/operations-dashboard/financial-overview (Dashboard 3)
router.get("/financial-overview", async (req, res) => {
  try {
    const month = typeof req.query.month === "string" && /^\d{4}-\d{2}$/.test(req.query.month)
      ? req.query.month
      : currentMonthKey();

    const allRecords = await prisma.propertyFinancialRecord.findMany({
      orderBy: [{ month: "asc" }, { property_name: "asc" }],
    });

    const monthRecords = allRecords.filter((r) => r.month === month);
    const summary = summarizeMonthRecords(monthRecords);

    const cashFlowPerProperty = monthRecords.map((r) => {
      const opEx =
        r.utility_expenses +
        r.tax_expenses +
        r.insurance_expenses +
        r.repairs_maintenance +
        r.other_operating_expenses;
      const net = r.rental_income - opEx - r.loan_debt_payments;
      return {
        id: r.id,
        property_name: r.property_name,
        rental_income: r.rental_income,
        operating_expenses: opEx,
        loan_debt_payments: r.loan_debt_payments,
        net_cash_flow: net,
        outstanding_obligations: r.outstanding_obligations,
        cash_position: r.cash_position,
        vacancy_lost_income: r.vacancy_lost_income,
        utility_expenses: r.utility_expenses,
        tax_expenses: r.tax_expenses,
        insurance_expenses: r.insurance_expenses,
        repairs_maintenance: r.repairs_maintenance,
        other_operating_expenses: r.other_operating_expenses,
        notes: r.notes,
      };
    });

    const monthsMap = new Map<string, any[]>();
    for (const r of allRecords) {
      const list = monthsMap.get(r.month) ?? [];
      list.push(r);
      monthsMap.set(r.month, list);
    }
    const cashFlowTrend = Array.from(monthsMap.entries()).map(([m, recs]) => {
      const s = summarizeMonthRecords(recs);
      return {
        month: m,
        rental_income: s.totalMonthlyRentalIncome,
        operating_expenses: s.totalMonthlyOperatingExpenses,
        net_cash_flow: s.portfolioCashFlow,
      };
    });

    // Also surface ticket-logged actual_cost totals for the selected month.
    const [yearStr, monthStr] = month.split("-");
    const monthStart = new Date(Number(yearStr), Number(monthStr) - 1, 1);
    const monthEnd = new Date(Number(yearStr), Number(monthStr), 1);
    const costTickets = await prisma.ticket.findMany({
      where: {
        created_at: { gte: monthStart, lt: monthEnd },
      },
      select: { pipeline_id: true, fields: true },
    });
    const ticketActualCostTotal = costTickets.reduce((sum, t) => {
      const val = Number((t.fields as any)?.actual_cost || 0);
      return sum + (Number.isFinite(val) ? val : 0);
    }, 0);

    res.json({
      month,
      metrics: summary,
      cashFlowPerProperty,
      cashFlowTrend,
      ticketActualCostTotal,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/v1/client/operations-dashboard/financial-overview (Upsert monthly property financials)
router.post("/financial-overview", async (req, res) => {
  try {
    const user = (req as any).user;
    if (user?.role !== "admin" && user?.role !== "team_lead") {
      res.status(403).json({ error: "Only admins or team leads can update financial records" });
      return;
    }

    const { month, property_name, notes, ...nums } = req.body || {};
    if (!month || !/^\d{4}-\d{2}$/.test(month) || !String(property_name ?? "").trim()) {
      res.status(400).json({ error: "Valid month (YYYY-MM) and property_name are required" });
      return;
    }

    const num = (v: any) => {
      const n = Number(v ?? 0);
      return Number.isFinite(n) ? n : 0;
    };

    const data = {
      rental_income: num(nums.rental_income),
      utility_expenses: num(nums.utility_expenses),
      tax_expenses: num(nums.tax_expenses),
      insurance_expenses: num(nums.insurance_expenses),
      loan_debt_payments: num(nums.loan_debt_payments),
      repairs_maintenance: num(nums.repairs_maintenance),
      other_operating_expenses: num(nums.other_operating_expenses),
      vacancy_lost_income: num(nums.vacancy_lost_income),
      outstanding_obligations: num(nums.outstanding_obligations),
      cash_position: num(nums.cash_position),
      notes: notes ? String(notes) : null,
      updated_by: user?.display_name || "admin",
    };

    const record = await prisma.propertyFinancialRecord.upsert({
      where: { month_property_name: { month, property_name: String(property_name).trim() } },
      update: data,
      create: { month, property_name: String(property_name).trim(), ...data },
    });

    res.status(201).json(record);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

export default router;

