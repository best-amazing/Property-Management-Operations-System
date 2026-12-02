import React, { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import toast from "react-hot-toast";
import { Navbar } from "../components/Navbar";
import { pmosApi } from "../services/pmosApi";
import { useMe } from "../hooks/useApi";
import { fmtDate } from "../utils/ui";

type TabId = "overview" | "employees" | "financials" | "compliance" | "workload" | "monthly_review";

function money(n: number | undefined | null): string {
  const val = Number(n ?? 0);
  return val.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
}

function defaultMonth(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export const OperationsDashboard: React.FC = () => {
  const { data: me } = useMe();
  const [tab, setTab] = useState<TabId>("overview");
  const [loading, setLoading] = useState(true);

  const [overview, setOverview] = useState<any>(null);
  const [employees, setEmployees] = useState<any[]>([]);
  const [compliance, setCompliance] = useState<any>(null);
  const [workload, setWorkload] = useState<any[]>([]);
  const [financials, setFinancials] = useState<any>(null);
  const [month, setMonth] = useState<string>(defaultMonth());

  // Cross-pipeline Saved View filter on Overview tab
  const [viewFilter, setViewFilter] = useState<string>("all");
  const [previewAtt, setPreviewAtt] = useState<{ att: any; url: string } | null>(null);

  // Financial entry form
  const [finProp, setFinProp] = useState("");
  const [finForm, setFinForm] = useState({
    rental_income: "",
    utility_expenses: "",
    tax_expenses: "",
    insurance_expenses: "",
    loan_debt_payments: "",
    repairs_maintenance: "",
    other_operating_expenses: "",
    vacancy_lost_income: "",
    outstanding_obligations: "",
    cash_position: "",
    notes: "",
  });
  const [savingFin, setSavingFin] = useState(false);

  const loadAll = async (targetMonth = month) => {
    setLoading(true);
    try {
      const [ov, emp, comp, wl, fin] = await Promise.all([
        pmosApi.getOperationsOverview(),
        pmosApi.getEmployeePerformance(),
        pmosApi.getComplianceDeadlines(),
        pmosApi.getPipelineWorkload(),
        pmosApi.getFinancialOverview(targetMonth),
      ]);
      setOverview(ov);
      setEmployees(emp.employees ?? []);
      setCompliance(comp);
      setWorkload(wl.workload ?? []);
      setFinancials(fin);
    } catch (err: any) {
      toast.error(err.message || "Failed to load operations dashboard");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll(month);
  }, [month]);

  const filteredTasks = useMemo(() => {
    const tasks: any[] = overview?.tasks ?? [];
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const weekEnd = todayStart + 7 * 86400000;
    const threeDaysAgo = Date.now() - 3 * 86400000;

    switch (viewFilter) {
      case "my_tasks":
        return tasks.filter(t => !t.completed_at && t.assigned_to === me?.display_name);
      case "overdue":
        return tasks.filter(t => !t.completed_at && t.due_date && new Date(t.due_date).getTime() < todayStart);
      case "due_today":
        return tasks.filter(t => {
          if (t.completed_at || !t.due_date) return false;
          const d = new Date(t.due_date);
          return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() === todayStart;
        });
      case "due_week":
        return tasks.filter(t => {
          if (t.completed_at || !t.due_date) return false;
          const ts = new Date(t.due_date).getTime();
          return ts >= todayStart && ts <= weekEnd;
        });
      case "critical_high":
        return tasks.filter(t => !t.completed_at && /^p[12]/i.test(String(t.tag ?? "")));
      case "pending_review":
        return tasks.filter(t => !t.completed_at && (t.manager_review_status === "Pending Review" || t.stage_name?.toLowerCase() === "manager review"));
      case "waiting":
        return tasks.filter(t => !t.completed_at && /awaiting|payment \/ confirmation/i.test(t.stage_name || ""));
      case "on_hold":
        return tasks.filter(t => t.stage_name?.toLowerCase() === "on hold");
      case "no_updates":
        return tasks.filter(t => !t.completed_at && new Date(t.last_updated_at || 0).getTime() < threeDaysAgo);
      case "completed_month":
        return tasks.filter(t => {
          if (!t.completed_at) return false;
          const c = new Date(t.completed_at);
          return c.getMonth() === now.getMonth() && c.getFullYear() === now.getFullYear();
        });
      default:
        return tasks.filter(t => !t.completed_at);
    }
  }, [overview, viewFilter, me?.display_name]);

  const openAttachment = async (att: any) => {
    try {
      const url = await pmosApi.fetchTicketAttachmentBlobUrl(att.id);
      setPreviewAtt({ att, url });
    } catch (e: any) {
      toast.error(e.message || "Failed to load attachment");
    }
  };

  const closePreview = () => {
    if (previewAtt?.url) URL.revokeObjectURL(previewAtt.url);
    setPreviewAtt(null);
  };

  const deleteAttachment = async (attId: string) => {
    try {
      await pmosApi.deleteTicketAttachment(attId);
      toast.success("Attachment deleted");
      if (previewAtt?.att.id === attId) closePreview();
      loadAll(month);
    } catch (e: any) {
      toast.error(e.message || "Failed to delete attachment");
    }
  };

  const handleSaveFinancial = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!finProp.trim()) {
      toast.error("Property name is required");
      return;
    }
    setSavingFin(true);
    try {
      await pmosApi.saveFinancialRecord({
        month,
        property_name: finProp.trim(),
        ...finForm,
      });
      toast.success(`Saved financials for ${finProp}`);
      setFinProp("");
      setFinForm({
        rental_income: "", utility_expenses: "", tax_expenses: "", insurance_expenses: "",
        loan_debt_payments: "", repairs_maintenance: "", other_operating_expenses: "",
        vacancy_lost_income: "", outstanding_obligations: "", cash_position: "", notes: "",
      });
      const fin = await pmosApi.getFinancialOverview(month);
      setFinancials(fin);
    } catch (err: any) {
      toast.error(err.message || "Failed to save financial record");
    } finally {
      setSavingFin(false);
    }
  };

  const ovMetrics = overview?.metrics ?? {};
  const compMetrics = compliance?.metrics ?? {};
  const finMetrics = financials?.metrics ?? {};
  const isPrivileged = me?.role === "admin" || me?.role === "team_lead";

  return (
    <div id="pmos-root" style={{ minHeight: "100vh", background: "var(--bg)" }}>
      <Navbar />
      <div style={{ maxWidth: 1240, margin: "0 auto", padding: "20px 24px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12, marginBottom: 16 }}>
          <div>
            <h2 style={{ margin: 0, fontSize: 20 }}>General Operations — Management Dashboard</h2>
            <p style={{ margin: "4px 0 0", fontSize: 13, color: "var(--ink-soft)" }}>
              Real-time overview across all 5 General Operations pipelines, accountability, compliance, and portfolio financials.
            </p>
          </div>
          <Link to="/board" className="pmos-btn sm">← Back to Board</Link>
        </div>

        <div className="pmos-segment" style={{ marginBottom: 18, flexWrap: "wrap" }}>
          {[
            { id: "overview", label: "Overview & Saved Views" },
            { id: "employees", label: "Employee Performance" },
            { id: "financials", label: "Portfolio Financials" },
            { id: "compliance", label: "Compliance & Deadlines" },
            { id: "workload", label: "Pipeline Workload" },
            { id: "monthly_review", label: "Monthly Review" },
          ].map(t => (
            <button
              key={t.id}
              className={`pmos-seg-btn ${tab === t.id ? "active" : ""}`}
              onClick={() => setTab(t.id as TabId)}
            >
              {t.label}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="pmos-empty">Loading dashboard metrics…</div>
        ) : tab === "overview" ? (
          <div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 12, marginBottom: 18 }}>
              {[
                { label: "Total Active Tasks", val: ovMetrics.totalActiveTasks ?? 0 },
                { label: "Overdue Tasks", val: ovMetrics.overdueTasks ?? 0, danger: (ovMetrics.overdueTasks ?? 0) > 0 },
                { label: "Due Today", val: ovMetrics.dueToday ?? 0 },
                { label: "Pending Manager Review", val: ovMetrics.pendingManagerReview ?? 0 },
                { label: "Critical / High Priority", val: ovMetrics.criticalHighPriority ?? 0 },
                { label: "Completed This Month", val: ovMetrics.completedThisMonth ?? 0 },
              ].map(k => (
                <div key={k.label} style={{ background: "var(--surface)", border: "1px solid var(--line)", borderRadius: 8, padding: 14 }}>
                  <div style={{ fontSize: 12, color: "var(--ink-soft)" }}>{k.label}</div>
                  <div style={{ fontSize: 24, fontWeight: 700, marginTop: 4, color: k.danger ? "#b91c1c" : "var(--ink)" }}>{k.val}</div>
                </div>
              ))}
            </div>

            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10, gap: 10, flexWrap: "wrap" }}>
              <h3 style={{ margin: 0, fontSize: 15 }}>Cross-Pipeline Tasks ({filteredTasks.length})</h3>
              <select value={viewFilter} onChange={e => setViewFilter(e.target.value)} style={{ padding: "6px 10px", borderRadius: 6, border: "1px solid var(--line)" }}>
                <option value="all">All Active Tasks</option>
                <option value="my_tasks">My Tasks</option>
                <option value="overdue">Overdue Tasks</option>
                <option value="due_today">Due Today</option>
                <option value="due_week">Due This Week (Next 7 Days)</option>
                <option value="critical_high">Critical & High Priority (P1/P2)</option>
                <option value="pending_review">Pending Manager Review</option>
                <option value="waiting">Waiting on Third Parties</option>
                <option value="on_hold">Tasks on Hold</option>
                <option value="no_updates">No Recent Updates (&gt;3d)</option>
                <option value="completed_month">Completed This Month</option>
              </select>
            </div>

            <div style={{ background: "var(--surface)", border: "1px solid var(--line)", borderRadius: 8, overflowX: "auto" }}>
              <table className="pmos-table" style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
                <thead>
                  <tr style={{ textAlign: "left", borderBottom: "1px solid var(--line)" }}>
                    <th style={{ padding: 10 }}>Task</th>
                    <th style={{ padding: 10 }}>Pipeline</th>
                    <th style={{ padding: 10 }}>Stage</th>
                    <th style={{ padding: 10 }}>Owner</th>
                    <th style={{ padding: 10 }}>Priority</th>
                    <th style={{ padding: 10 }}>Deadline</th>
                    <th style={{ padding: 10 }}>Attachments</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredTasks.length === 0 ? (
                    <tr><td colSpan={7} style={{ padding: 18, textAlign: "center", color: "var(--ink-soft)" }}>No tasks match this view.</td></tr>
                  ) : filteredTasks.map(t => (
                    <tr key={t.id} style={{ borderBottom: "1px solid var(--line)" }}>
                      <td style={{ padding: 10, fontWeight: 500 }}>{t.title}</td>
                      <td style={{ padding: 10 }}>{t.pipeline_label}</td>
                      <td style={{ padding: 10 }}>{t.stage_name}</td>
                      <td style={{ padding: 10 }}>{t.assigned_to || "Unassigned"}</td>
                      <td style={{ padding: 10 }}>{t.tag || "—"}</td>
                      <td style={{ padding: 10 }}>{t.due_date ? fmtDate(t.due_date) : "—"}</td>
                      <td style={{ padding: 10 }}>
                        {(t.attachments ?? []).length === 0 ? "—" : (
                          <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                            {t.attachments.map((a: any) => (
                              <span key={a.id} style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                                <button type="button" className="pmos-btn sm" onClick={() => openAttachment(a)}>{a.file_name}</button>
                                <button type="button" className="pmos-btn sm" onClick={() => deleteAttachment(a.id)} title="Delete attachment">×</button>
                              </span>
                            ))}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : tab === "employees" ? (
          <div style={{ background: "var(--surface)", border: "1px solid var(--line)", borderRadius: 8, overflowX: "auto" }}>
            <table className="pmos-table" style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
              <thead>
                <tr style={{ textAlign: "left", borderBottom: "1px solid var(--line)" }}>
                  <th style={{ padding: 10 }}>Employee</th>
                  <th style={{ padding: 10 }}>Assigned</th>
                  <th style={{ padding: 10 }}>Active</th>
                  <th style={{ padding: 10 }}>Completed</th>
                  <th style={{ padding: 10 }}>Overdue</th>
                  <th style={{ padding: 10 }}>Completion %</th>
                  <th style={{ padding: 10 }}>On-Time %</th>
                  <th style={{ padding: 10 }}>Avg Days</th>
                  <th style={{ padding: 10 }}>Pending Review</th>
                  <th style={{ padding: 10 }}>Update Compliance</th>
                  <th style={{ padding: 10 }}>Reopened</th>
                </tr>
              </thead>
              <tbody>
                {employees.length === 0 ? (
                  <tr><td colSpan={11} style={{ padding: 18, textAlign: "center", color: "var(--ink-soft)" }}>No General Operations tasks yet.</td></tr>
                ) : employees.map(e => (
                  <tr key={e.employee} style={{ borderBottom: "1px solid var(--line)" }}>
                    <td style={{ padding: 10, fontWeight: 600 }}>{e.employee}</td>
                    <td style={{ padding: 10 }}>{e.tasksAssigned}</td>
                    <td style={{ padding: 10 }}>{e.activeTasks}</td>
                    <td style={{ padding: 10 }}>{e.tasksCompleted}</td>
                    <td style={{ padding: 10, color: e.overdueTasks > 0 ? "#b91c1c" : undefined }}>{e.overdueTasks}</td>
                    <td style={{ padding: 10 }}>{e.completionRate}%</td>
                    <td style={{ padding: 10 }}>{e.onTimeCompletionRate}%</td>
                    <td style={{ padding: 10 }}>{e.avgCompletionDays}d</td>
                    <td style={{ padding: 10 }}>{e.pendingReview}</td>
                    <td style={{ padding: 10 }}>{e.taskUpdatesComplianceRate}%</td>
                    <td style={{ padding: 10 }}>{e.reopenedTasks}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : tab === "financials" ? (
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 14 }}>
              <label style={{ fontSize: 13, fontWeight: 600 }}>Month:</label>
              <input type="month" value={month} onChange={e => setMonth(e.target.value)} style={{ padding: "5px 8px", borderRadius: 6, border: "1px solid var(--line)" }} />
              <span style={{ fontSize: 12, color: "var(--ink-soft)" }}>
                Ticket-logged Actual Costs this month: <b>{money(financials?.ticketActualCostTotal)}</b>
              </span>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 12, marginBottom: 18 }}>
              {[
                { label: "Total Monthly Rental Income", val: money(finMetrics.totalMonthlyRentalIncome) },
                { label: "Total Operating Expenses", val: money(finMetrics.totalMonthlyOperatingExpenses) },
                { label: "Net Operating Cash Flow", val: money(finMetrics.netOperatingCashFlow) },
                { label: "Portfolio Cash Flow (After Debt)", val: money(finMetrics.portfolioCashFlow) },
                { label: "Outstanding Obligations", val: money(finMetrics.outstandingPropertyObligations) },
                { label: "Total Portfolio Cash Position", val: money(finMetrics.totalPortfolioCashPosition) },
                { label: "Vacancy-Related Lost Income", val: money(finMetrics.vacancyRelatedLostIncome) },
              ].map(k => (
                <div key={k.label} style={{ background: "var(--surface)", border: "1px solid var(--line)", borderRadius: 8, padding: 12 }}>
                  <div style={{ fontSize: 12, color: "var(--ink-soft)" }}>{k.label}</div>
                  <div style={{ fontSize: 20, fontWeight: 700, marginTop: 4 }}>{k.val}</div>
                </div>
              ))}
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 10, marginBottom: 18 }}>
              {[
                { label: "Utilities", val: money(finMetrics.utilityExpenses) },
                { label: "Taxes", val: money(finMetrics.taxExpenses) },
                { label: "Insurance", val: money(finMetrics.insuranceExpenses) },
                { label: "Loan / Debt", val: money(finMetrics.loanDebtPayments) },
                { label: "Repairs & Maint.", val: money(finMetrics.repairsMaintenanceExpenses) },
              ].map(b => (
                <div key={b.label} style={{ background: "var(--surface)", border: "1px solid var(--line)", borderRadius: 6, padding: 10, fontSize: 13 }}>
                  <span style={{ color: "var(--ink-soft)" }}>{b.label}: </span>
                  <b>{b.val}</b>
                </div>
              ))}
            </div>

            <h3 style={{ fontSize: 15, marginBottom: 8 }}>Cash Flow Per Property ({month})</h3>
            <div style={{ background: "var(--surface)", border: "1px solid var(--line)", borderRadius: 8, overflowX: "auto", marginBottom: 18 }}>
              <table className="pmos-table" style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
                <thead>
                  <tr style={{ textAlign: "left", borderBottom: "1px solid var(--line)" }}>
                    <th style={{ padding: 10 }}>Property</th>
                    <th style={{ padding: 10 }}>Rental Income</th>
                    <th style={{ padding: 10 }}>Operating Exp.</th>
                    <th style={{ padding: 10 }}>Loan / Debt</th>
                    <th style={{ padding: 10 }}>Net Cash Flow</th>
                    <th style={{ padding: 10 }}>Obligations</th>
                    <th style={{ padding: 10 }}>Cash Position</th>
                  </tr>
                </thead>
                <tbody>
                  {(financials?.cashFlowPerProperty ?? []).length === 0 ? (
                    <tr><td colSpan={7} style={{ padding: 16, textAlign: "center", color: "var(--ink-soft)" }}>No financial entries recorded for {month}.</td></tr>
                  ) : financials.cashFlowPerProperty.map((r: any) => (
                    <tr key={r.id} style={{ borderBottom: "1px solid var(--line)" }}>
                      <td style={{ padding: 10, fontWeight: 600 }}>{r.property_name}</td>
                      <td style={{ padding: 10 }}>{money(r.rental_income)}</td>
                      <td style={{ padding: 10 }}>{money(r.operating_expenses)}</td>
                      <td style={{ padding: 10 }}>{money(r.loan_debt_payments)}</td>
                      <td style={{ padding: 10, fontWeight: 600 }}>{money(r.net_cash_flow)}</td>
                      <td style={{ padding: 10 }}>{money(r.outstanding_obligations)}</td>
                      <td style={{ padding: 10 }}>{money(r.cash_position)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {isPrivileged && (
              <form onSubmit={handleSaveFinancial} style={{ background: "var(--surface)", border: "1px solid var(--line)", borderRadius: 8, padding: 16 }}>
                <h3 style={{ margin: "0 0 12px", fontSize: 15 }}>Add / Update Monthly Property Financial Entry ({month})</h3>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 10 }}>
                  <div className="pmos-field">
                    <label>Property Name *</label>
                    <input placeholder="e.g. Maplewood Apartments" value={finProp} onChange={e => setFinProp(e.target.value)} />
                  </div>
                  {[
                    { k: "rental_income", label: "Rental Income ($)" },
                    { k: "utility_expenses", label: "Utility Expenses ($)" },
                    { k: "tax_expenses", label: "Tax Expenses ($)" },
                    { k: "insurance_expenses", label: "Insurance Expenses ($)" },
                    { k: "loan_debt_payments", label: "Loan / Debt Payments ($)" },
                    { k: "repairs_maintenance", label: "Repairs & Maint. ($)" },
                    { k: "other_operating_expenses", label: "Other OpEx ($)" },
                    { k: "vacancy_lost_income", label: "Vacancy Lost Income ($)" },
                    { k: "outstanding_obligations", label: "Outstanding Obligations ($)" },
                    { k: "cash_position", label: "Cash Position ($)" },
                  ].map(f => (
                    <div className="pmos-field" key={f.k}>
                      <label>{f.label}</label>
                      <input
                        type="number"
                        step="0.01"
                        value={(finForm as any)[f.k]}
                        onChange={e => setFinForm(prev => ({ ...prev, [f.k]: e.target.value }))}
                      />
                    </div>
                  ))}
                </div>
                <button type="submit" className="pmos-btn primary sm" disabled={savingFin} style={{ marginTop: 10 }}>
                  {savingFin ? "Saving…" : "Save Monthly Entry"}
                </button>
              </form>
            )}
          </div>
        ) : tab === "compliance" ? (
          <div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 12, marginBottom: 18 }}>
              {[
                { label: "Upcoming (Next 30d)", val: compMetrics.upcoming30Days ?? 0 },
                { label: "Upcoming (Next 60d)", val: compMetrics.upcoming60Days ?? 0 },
                { label: "Overdue Compliance", val: compMetrics.overdueComplianceTasks ?? 0, danger: (compMetrics.overdueComplianceTasks ?? 0) > 0 },
                { label: "Open Tax Liens", val: compMetrics.openTaxLiens ?? 0 },
                { label: "Open POS / Compliance", val: compMetrics.openPosComplianceIssues ?? 0 },
                { label: "Pending Municipal Apps", val: compMetrics.pendingMunicipalApplications ?? 0 },
                { label: "Insurance Expirations", val: compMetrics.insuranceExpirations ?? 0 },
                { label: "Property Tax Deadlines", val: compMetrics.propertyTaxDeadlines ?? 0 },
              ].map(k => (
                <div key={k.label} style={{ background: "var(--surface)", border: "1px solid var(--line)", borderRadius: 8, padding: 14 }}>
                  <div style={{ fontSize: 12, color: "var(--ink-soft)" }}>{k.label}</div>
                  <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4, color: k.danger ? "#b91c1c" : "var(--ink)" }}>{k.val}</div>
                </div>
              ))}
            </div>
            <div style={{ background: "var(--surface)", border: "1px solid var(--line)", borderRadius: 8, overflowX: "auto" }}>
              <table className="pmos-table" style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
                <thead>
                  <tr style={{ textAlign: "left", borderBottom: "1px solid var(--line)" }}>
                    <th style={{ padding: 10 }}>Task</th>
                    <th style={{ padding: 10 }}>Pipeline</th>
                    <th style={{ padding: 10 }}>Stage</th>
                    <th style={{ padding: 10 }}>Property</th>
                    <th style={{ padding: 10 }}>Owner</th>
                    <th style={{ padding: 10 }}>Deadline</th>
                  </tr>
                </thead>
                <tbody>
                  {(compliance?.upcomingItems ?? []).length === 0 ? (
                    <tr><td colSpan={6} style={{ padding: 18, textAlign: "center", color: "var(--ink-soft)" }}>No deadlines in the next 60 days.</td></tr>
                  ) : compliance.upcomingItems.map((t: any) => (
                    <tr key={t.id} style={{ borderBottom: "1px solid var(--line)" }}>
                      <td style={{ padding: 10, fontWeight: 500 }}>{t.title}</td>
                      <td style={{ padding: 10 }}>{t.pipeline_label}</td>
                      <td style={{ padding: 10 }}>{t.stage_name}</td>
                      <td style={{ padding: 10 }}>{t.property || "—"}</td>
                      <td style={{ padding: 10 }}>{t.assigned_to || "—"}</td>
                      <td style={{ padding: 10, color: t.overdue ? "#b91c1c" : undefined }}>{fmtDate(t.due_date)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : tab === "workload" ? (
          <div style={{ background: "var(--surface)", border: "1px solid var(--line)", borderRadius: 8, overflowX: "auto" }}>
            <table className="pmos-table" style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
              <thead>
                <tr style={{ textAlign: "left", borderBottom: "1px solid var(--line)" }}>
                  <th style={{ padding: 10 }}>Pipeline</th>
                  <th style={{ padding: 10 }}>Open</th>
                  <th style={{ padding: 10 }}>Waiting / Pending</th>
                  <th style={{ padding: 10 }}>In Review</th>
                  <th style={{ padding: 10 }}>Overdue</th>
                  <th style={{ padding: 10 }}>Completed</th>
                </tr>
              </thead>
              <tbody>
                {workload.map(w => (
                  <tr key={w.id} style={{ borderBottom: "1px solid var(--line)" }}>
                    <td style={{ padding: 10, fontWeight: 600 }}>{w.label}</td>
                    <td style={{ padding: 10 }}>{w.open}</td>
                    <td style={{ padding: 10 }}>{w.waitingOrPending}</td>
                    <td style={{ padding: 10 }}>{w.inReview}</td>
                    <td style={{ padding: 10, color: w.overdue > 0 ? "#b91c1c" : undefined }}>{w.overdue}</td>
                    <td style={{ padding: 10 }}>{w.completed}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 14 }}>
            <div style={{ background: "var(--surface)", border: "1px solid var(--line)", borderRadius: 8, padding: 16 }}>
              <h3 style={{ margin: "0 0 8px", fontSize: 15 }}>1. Task Performance</h3>
              <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13, lineHeight: 1.7 }}>
                <li>Active / Carried Forward: <b>{ovMetrics.totalActiveTasks ?? 0}</b></li>
                <li>Completed This Month: <b>{ovMetrics.completedThisMonth ?? 0}</b></li>
                <li>Overdue Tasks: <b>{ovMetrics.overdueTasks ?? 0}</b></li>
                <li>Critical / High Escalations: <b>{ovMetrics.criticalHighPriority ?? 0}</b></li>
              </ul>
            </div>
            <div style={{ background: "var(--surface)", border: "1px solid var(--line)", borderRadius: 8, padding: 16 }}>
              <h3 style={{ margin: "0 0 8px", fontSize: 15 }}>2. Portfolio Financial Performance ({month})</h3>
              <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13, lineHeight: 1.7 }}>
                <li>Total Monthly Income: <b>{money(finMetrics.totalMonthlyRentalIncome)}</b></li>
                <li>Total Monthly Expenses: <b>{money(finMetrics.totalMonthlyOperatingExpenses)}</b></li>
                <li>Net Monthly Cash Flow: <b>{money(finMetrics.portfolioCashFlow)}</b></li>
                <li>Outstanding Obligations: <b>{money(finMetrics.outstandingPropertyObligations)}</b></li>
                <li>Available Cash Position: <b>{money(finMetrics.totalPortfolioCashPosition)}</b></li>
              </ul>
            </div>
            <div style={{ background: "var(--surface)", border: "1px solid var(--line)", borderRadius: 8, padding: 16 }}>
              <h3 style={{ margin: "0 0 8px", fontSize: 15 }}>3. Compliance & Risk</h3>
              <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13, lineHeight: 1.7 }}>
                <li>Upcoming Deadlines (30d): <b>{compMetrics.upcoming30Days ?? 0}</b></li>
                <li>Overdue Compliance Tasks: <b>{compMetrics.overdueComplianceTasks ?? 0}</b></li>
                <li>Open Tax Liens: <b>{compMetrics.openTaxLiens ?? 0}</b></li>
                <li>Open POS / Violations: <b>{compMetrics.openPosComplianceIssues ?? 0}</b></li>
                <li>Insurance Expirations: <b>{compMetrics.insuranceExpirations ?? 0}</b></li>
              </ul>
            </div>
            <div style={{ background: "var(--surface)", border: "1px solid var(--line)", borderRadius: 8, padding: 16 }}>
              <h3 style={{ margin: "0 0 8px", fontSize: 15 }}>4. Financing & Banking</h3>
              <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13, lineHeight: 1.7 }}>
                <li>Open Financing Tasks: <b>{workload.find(w => w.id === "financing_banking")?.open ?? 0}</b></li>
                <li>Waiting on Institution: <b>{workload.find(w => w.id === "financing_banking")?.waitingOrPending ?? 0}</b></li>
                <li>In Review: <b>{workload.find(w => w.id === "financing_banking")?.inReview ?? 0}</b></li>
                <li>Completed: <b>{workload.find(w => w.id === "financing_banking")?.completed ?? 0}</b></li>
              </ul>
            </div>
          </div>
        )}
      </div>

      {previewAtt && (
        <div className="pmos-modal-bg show" onClick={closePreview}>
          <div className="pmos-modal" style={{ maxWidth: 760, width: "92vw" }} onClick={e => e.stopPropagation()}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
              <h3 style={{ margin: 0, fontSize: 15 }}>{previewAtt.att.file_name}</h3>
              <div style={{ display: "flex", gap: 8 }}>
                <a className="pmos-btn sm" href={previewAtt.url} download={previewAtt.att.file_name}>Download</a>
                <button type="button" className="pmos-btn sm" onClick={closePreview}>Close</button>
              </div>
            </div>
            {previewAtt.att.mime_type?.startsWith("image/") ? (
              <img src={previewAtt.url} alt={previewAtt.att.file_name} style={{ maxWidth: "100%", maxHeight: "70vh", display: "block", margin: "0 auto" }} />
            ) : previewAtt.att.mime_type === "application/pdf" ? (
              <iframe src={previewAtt.url} title={previewAtt.att.file_name} style={{ width: "100%", height: "70vh", border: "1px solid var(--line)" }} />
            ) : (
              <p style={{ fontSize: 13, color: "var(--ink-soft)" }}>Use Download above to open this file.</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

