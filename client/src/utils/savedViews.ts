import { Pipeline, Ticket } from "../types/pmos";
import { ageDays } from "./ui";

export type SavedViewId =
  | "all"
  | "my_tasks"
  | "overdue"
  | "due_today"
  | "due_week"
  | "critical_high"
  | "pending_review"
  | "waiting_third_parties"
  | "on_hold"
  | "no_recent_updates"
  | "completed_month"
  | "by_employee"
  | "by_property";

export const SAVED_VIEWS: { id: SavedViewId; label: string }[] = [
  { id: "all", label: "All Tickets" },
  { id: "my_tasks", label: "My Tasks" },
  { id: "overdue", label: "Overdue Tasks" },
  { id: "due_today", label: "Due Today" },
  { id: "due_week", label: "Due This Week" },
  { id: "critical_high", label: "Critical & High Priority" },
  { id: "pending_review", label: "Pending Review" },
  { id: "waiting_third_parties", label: "Waiting on Third Parties" },
  { id: "on_hold", label: "Tasks on Hold" },
  { id: "no_recent_updates", label: "No Recent Updates (>3d)" },
  { id: "completed_month", label: "Completed This Month" },
  { id: "by_employee", label: "Tasks by Employee" },
  { id: "by_property", label: "Tasks by Property" },
];

const WAITING_STAGES = new Set([
  "awaiting provider",
  "awaiting institution",
  "awaiting input",
  "awaiting municipality / agency",
  "awaiting payment / third party",
]);

function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function addBusinessDaysBack(from: Date, businessDays: number): Date {
  const cur = new Date(from);
  let remaining = businessDays;
  while (remaining > 0) {
    cur.setDate(cur.getDate() - 1);
    const day = cur.getDay();
    if (day !== 0 && day !== 6) remaining--;
  }
  return cur;
}

export function isTicketOverdue(t: Ticket, tagOpts: any[] = []): boolean {
  if (t.completed_at) return false;
  const opt = tagOpts.find((o: any) => o.name === t.tag);
  const slaOverdue = !!(opt && ageDays(t.stage_entered_at) >= opt.slaDays);
  const dueOverdue = !!(t.due_date && new Date(t.due_date).getTime() < startOfDay(new Date()).getTime());
  return slaOverdue || dueOverdue;
}

export function filterTicketsBySavedView(
  tickets: Ticket[],
  view: SavedViewId,
  pipeline: Pipeline | null,
  currentUserDisplayName?: string
): Ticket[] {
  const stages = (pipeline?.stages as string[] | undefined) ?? [];
  const tagOpts = (pipeline?.tag_field as any)?.options ?? [];
  const now = new Date();
  const todayStart = startOfDay(now);
  const tomorrowStart = new Date(todayStart);
  tomorrowStart.setDate(tomorrowStart.getDate() + 1);
  const nextWeekEnd = new Date(todayStart);
  nextWeekEnd.setDate(nextWeekEnd.getDate() + 7);
  const staleCutoff = addBusinessDaysBack(now, 3);

  const stageNameOf = (t: Ticket) => String(stages[t.stage_index] ?? "").trim().toLowerCase();

  switch (view) {
    case "all":
      return tickets;
    case "my_tasks":
      return tickets.filter(t => !t.completed_at && currentUserDisplayName && t.assigned_to === currentUserDisplayName);
    case "overdue":
      return tickets.filter(t => isTicketOverdue(t, tagOpts));
    case "due_today":
      return tickets.filter(t => {
        if (t.completed_at || !t.due_date) return false;
        const d = startOfDay(new Date(t.due_date));
        return d.getTime() === todayStart.getTime();
      });
    case "due_week":
      return tickets.filter(t => {
        if (t.completed_at || !t.due_date) return false;
        const d = startOfDay(new Date(t.due_date));
        return d.getTime() >= todayStart.getTime() && d.getTime() <= nextWeekEnd.getTime();
      });
    case "critical_high":
      return tickets.filter(t => {
        if (t.completed_at) return false;
        const tag = String(t.tag ?? "").toLowerCase();
        return tag.startsWith("p1") || tag.startsWith("p2") || tag === "emergency" || tag === "urgent" || tag === "severe" || tag === "high" || tag === "hot";
      });
    case "pending_review":
      return tickets.filter(t => {
        const status = t.manager_review_status ?? t.fields?.manager_review_status;
        return status === "Pending Review" || stageNameOf(t) === "manager review";
      });
    case "waiting_third_parties":
      return tickets.filter(t => !t.completed_at && WAITING_STAGES.has(stageNameOf(t)));
    case "on_hold":
      return tickets.filter(t => stageNameOf(t) === "on hold");
    case "no_recent_updates":
      return tickets.filter(t => {
        if (t.completed_at) return false;
        const updatedAt = new Date(t.last_updated_at || t.stage_entered_at);
        return updatedAt.getTime() < staleCutoff.getTime();
      });
    case "completed_month":
      return tickets.filter(t => {
        if (!t.completed_at) return false;
        const c = new Date(t.completed_at);
        return c.getMonth() === now.getMonth() && c.getFullYear() === now.getFullYear();
      });
    case "by_employee":
    case "by_property":
      return tickets.filter(t => !t.completed_at);
    default:
      return tickets;
  }
}

export function groupTickets(
  tickets: Ticket[],
  groupBy: "by_employee" | "by_property"
): { group: string; items: Ticket[] }[] {
  const map = new Map<string, Ticket[]>();
  for (const t of tickets) {
    const key =
      groupBy === "by_employee"
        ? (t.assigned_to?.trim() || "Unassigned")
        : (t.property?.trim() || "No Property / Corporate");
    const list = map.get(key) ?? [];
    list.push(t);
    map.set(key, list);
  }
  return Array.from(map.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([group, items]) => ({ group, items }));
}

