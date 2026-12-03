import { notifyTicketAssigned, notifyTicketStatusUpdated, resolveAssigneeEmail } from "./notification.service";

import prisma from "../utils/prisma";

function isCompletedStage(stages: any[] | undefined, stageIndex: number): boolean {
  if (!stages || stages.length === 0) return false;
  const name = String(stages[stageIndex] ?? "").trim().toLowerCase();
  if (name === "completed" || name === "resolved / completed") return true;
  // Legacy pipelines without an "On Hold" final stage treat the last stage as completed.
  const hasOnHoldLast = String(stages[stages.length - 1] ?? "").trim().toLowerCase() === "on hold";
  return !hasOnHoldLast && stageIndex === stages.length - 1;
}

function isManagerReviewStage(stages: any[] | undefined, stageIndex: number): boolean {
  if (!stages || stages.length === 0) return false;
  return String(stages[stageIndex] ?? "").trim().toLowerCase() === "manager review";
}

const WAITING_STAGE_NAMES = new Set([
  "awaiting provider",
  "awaiting institution",
  "awaiting input",
  "awaiting municipality / agency",
  "awaiting payment / third party",
]);

function validateGeneralOpsRules(params: {
  stages: any[] | undefined;
  stageIndex: number;
  assignedTo: string | null | undefined;
  dueDate: Date | string | null | undefined;
  prevDueDate?: Date | null;
  fields: Record<string, any> | undefined;
  nextFollowUpAt?: Date | null;
  managerApprovalRequired: boolean;
  managerReviewStatus: string | null | undefined;
}) {
  const {
    stages,
    stageIndex,
    assignedTo,
    dueDate,
    prevDueDate,
    fields,
    nextFollowUpAt,
    managerApprovalRequired,
    managerReviewStatus,
  } = params;

  if (!String(assignedTo ?? "").trim()) {
    throw new Error("Assigned To is required for General Operations tasks");
  }
  if (!dueDate) {
    throw new Error("Delivery Deadline is required for General Operations tasks");
  }

  const stageName = String(stages?.[stageIndex] ?? "").trim().toLowerCase();

  if (WAITING_STAGE_NAMES.has(stageName)) {
    if (!nextFollowUpAt && !String(fields?.next_follow_up_date ?? "").trim()) {
      throw new Error("Next Follow-Up Date is required for waiting stages");
    }
    if (!String(fields?.waiting_on ?? "").trim()) {
      throw new Error("Waiting On is required for waiting stages");
    }
  }

  const isDeadlineExtended =
    prevDueDate && dueDate && new Date(dueDate).getTime() > new Date(prevDueDate).getTime();
  if (stageName === "on hold" && !String(fields?.reason_for_delay ?? "").trim()) {
    throw new Error("Reason for Delay / Hold is required when placing a task On Hold");
  }
  if (isDeadlineExtended && !String(fields?.reason_for_delay ?? "").trim()) {
    throw new Error("Reason for Delay / Hold is required when extending a delivery deadline");
  }

  if (isCompletedStage(stages, stageIndex)) {
    if (
      managerReviewStatus === "Revisions Required" ||
      managerReviewStatus === "Rejected / Reconsider"
    ) {
      throw new Error(`Task cannot be completed while Manager Review Status is "${managerReviewStatus}"`);
    }
    if (managerApprovalRequired && managerReviewStatus !== "Approved") {
      throw new Error("Manager approval is required before completing this task");
    }
    if (!String(fields?.completion_summary ?? "").trim()) {
      throw new Error("Completion Summary is required before completing this task");
    }
  }
}

function parseDateValue(val: unknown): Date | null {
  if (!val || typeof val !== "string") return null;
  const iso = val.includes("T") ? val : `${val}T00:00:00.000Z`;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

function extractTrackingPatch(fields: Record<string, any> | undefined, direct: any) {
  const patch: Record<string, any> = {};
  if (direct?.next_follow_up_at !== undefined) {
    patch.next_follow_up_at = direct.next_follow_up_at ? new Date(direct.next_follow_up_at) : null;
  } else if (fields && "next_follow_up_date" in fields) {
    patch.next_follow_up_at = parseDateValue(fields.next_follow_up_date);
  }

  if (direct?.manager_approval_required !== undefined) {
    patch.manager_approval_required = Boolean(direct.manager_approval_required);
  } else if (fields && "manager_approval_required" in fields) {
    const v = fields.manager_approval_required;
    patch.manager_approval_required = v === true || v === "Yes" || v === "yes";
  }

  if (direct?.manager_review_status !== undefined) {
    patch.manager_review_status = direct.manager_review_status || null;
  } else if (fields && "manager_review_status" in fields) {
    patch.manager_review_status = fields.manager_review_status || null;
  }
  return patch;
}

export const ticketService = {
  findAllByPipeline: async (pipelineId: string, user?: any, explicitAssignedTo?: string) => {
    const where: any = { pipeline_id: pipelineId };
    
    if (explicitAssignedTo) {
      where.assigned_to = explicitAssignedTo;
    }
    
    if (user) {
      if (user.role === "team_lead") {
        if (!explicitAssignedTo) {
          const members = user.team_id
            ? await prisma.user.findMany({ where: { team_id: user.team_id }, select: { display_name: true } })
            : [];
          const memberNames = members.map((m: any) => m.display_name);
          if (user.display_name && !memberNames.includes(user.display_name)) {
            memberNames.push(user.display_name);
          }
          // A team lead sees tickets assigned to members of their team (by
          // assignee name). Do NOT broad-match by team_id, otherwise admin
          // assigned or unassigned tickets that merely carry the team id leak
          // into the lead's board.
          where.OR = [{ assigned_to: { in: memberNames } }];
        }
      } else if (user.role === "staff") {
        // Staff only ever see their own tickets, regardless of their staff
        // type's department/pipeline permissions. Those lists control which
        // boards they can navigate to, not which tickets they can see.
        if (!explicitAssignedTo) {
          where.OR = [
            { assigned_to: user.display_name }
          ];
        }
      }
    }
    
    return prisma.ticket.findMany({ where, include: { team: { select: { id: true, name: true } } } });
  },
  findById: (id: string) => prisma.ticket.findUnique({ where: { id } }),
  create: async (data: any) => {
    const pipeline = data.pipeline_id
      ? await prisma.pipeline.findUnique({
          where: { id: data.pipeline_id },
          select: { stages: true, default_checklist: true, department: { select: { name: true } } },
        })
      : null;
    const stages = pipeline?.stages as any[] | undefined;
    const stageIndex = data.stage_index ?? 0;

    const defaultChecklist = pipeline?.default_checklist as any[] | undefined;
    const checklist = data.checklist
      ? data.checklist
      : (defaultChecklist ? defaultChecklist.map((label: any) => ({ label, done: false })) : []);

    const history = data.history
      ? data.history
      : [{
          stage_index: stageIndex,
          stage_name: stages?.[stageIndex] ?? String(stageIndex),
          entered_at: new Date().toISOString(),
          user: data.created_by || "system",
        }];

    // Fold everything that isn't a dedicated column into the custom `fields`
    // JSON object (e.g. category, motivation, custom pipeline fields).
    const KNOWN_COLUMNS = [
      "title", "task_details", "property", "unit", "tag", "priority", "due_date",
      "assigned_to", "stage_index", "pipeline_id", "team_id",
      "checklist", "history", "created_by", "fields",
      "next_follow_up_at", "manager_approval_required", "manager_review_status",
    ];
    const fields: any = { ...(data.fields || {}) };
    for (const key of Object.keys(data)) {
      if (!KNOWN_COLUMNS.includes(key) && data[key] !== undefined) {
        fields[key] = data[key];
      }
    }

    const trackingPatch = extractTrackingPatch(fields, data);

    if (pipeline?.department?.name === "General Operations") {
      validateGeneralOpsRules({
        stages,
        stageIndex,
        assignedTo: data.assigned_to,
        dueDate: data.due_date,
        fields,
        nextFollowUpAt: trackingPatch.next_follow_up_at,
        managerApprovalRequired: Boolean(trackingPatch.manager_approval_required),
        managerReviewStatus: trackingPatch.manager_review_status,
      });
    }

    const ticket = await prisma.ticket.create({
      data: {
        pipeline_id: data.pipeline_id,
        title: data.title,
        task_details: data.task_details ?? null,
        property: data.property ?? null,
        unit: data.unit ?? null,
        tag: data.tag ?? null,
        priority: data.priority ?? null,
        due_date: data.due_date ?? null,
        assigned_to: data.assigned_to ?? null,
        team_id: data.team_id ?? null,
        stage_index: stageIndex,
        checklist,
        history,
        stage_entered_at: new Date(),
        last_updated_at: new Date(),
        completed_at: isCompletedStage(stages, stageIndex) ? new Date() : null,
        ...trackingPatch,
        fields,
      },
    });
    if (ticket.assigned_to) {
      console.log(`[notification] ticket created id=${ticket.id} assigned_to=${ticket.assigned_to}`);
      const email = await resolveAssigneeEmail(ticket.assigned_to);
      if (email) {
        notifyTicketAssigned(email, ticket, data.created_by || "system").catch((err) =>
          console.error(`[notification] FAILED ticket-assigned email: ${err.message}`)
        );
      } else {
        console.log(`[notification] skip ticket-assigned email for ${ticket.assigned_to}`);
      }
    } else {
      console.log(`[notification] ticket created id=${ticket.id} with NO assignee, skipping email`);
    }
    return ticket;
  },
  update: async (id: string, data: any, user?: { display_name: string }) => {
    const existing = await prisma.ticket.findUnique({
      where: { id },
      select: {
        pipeline_id: true,
        stage_index: true,
        history: true,
        assigned_to: true,
        title: true,
        property: true,
        unit: true,
        due_date: true,
        fields: true,
        manager_approval_required: true,
        manager_review_status: true,
        reopened_count: true,
      },
    });
    if (!existing) {
      throw new Error("Ticket not found");
    }

    const mergedFields = data.fields !== undefined
      ? { ...(existing.fields as any), ...data.fields }
      : (existing.fields as Record<string, any> | undefined);

    if (data.fields !== undefined) {
      data.fields = mergedFields;
    }

    const trackingPatch = extractTrackingPatch(
      data.fields !== undefined ? mergedFields : undefined,
      data
    );
    Object.assign(data, trackingPatch);
    data.last_updated_at = new Date();

    let reopenedIncrement = false;

    if (
      trackingPatch.manager_review_status === "Revisions Required" &&
      existing.manager_review_status !== "Revisions Required"
    ) {
      reopenedIncrement = true;
    }

    const pipeline = await prisma.pipeline.findUnique({
      where: { id: existing.pipeline_id },
      select: { stages: true, department: { select: { name: true } } },
    });
    const stages = pipeline?.stages as any[] | undefined;

    if (data.stage_index !== undefined) {
      const history = (existing.history as any[]) || [];
      history.push({
        stage_index: data.stage_index,
        stage_name: stages?.[data.stage_index] ?? String(data.stage_index),
        entered_at: new Date().toISOString(),
        user: user?.display_name || "system",
      });
      data.history = history;

      const wasCompleted = isCompletedStage(stages, existing.stage_index);
      const isNowCompleted = isCompletedStage(stages, data.stage_index);
      if (isNowCompleted) {
        data.completed_at = new Date();
      } else if (wasCompleted) {
        data.completed_at = null;
        reopenedIncrement = true;
      }

      const approvalRequired =
        trackingPatch.manager_approval_required ?? existing.manager_approval_required;
      const currentReviewStatus =
        trackingPatch.manager_review_status ?? existing.manager_review_status;
      if (
        isManagerReviewStage(stages, data.stage_index) &&
        approvalRequired &&
        currentReviewStatus !== "Approved"
      ) {
        data.manager_review_status = "Pending Review";
        data.fields = { ...(mergedFields || {}), manager_review_status: "Pending Review" };
      }
    }

    if (pipeline?.department?.name === "General Operations") {
      validateGeneralOpsRules({
        stages,
        stageIndex: data.stage_index ?? existing.stage_index,
        assignedTo: data.assigned_to !== undefined ? data.assigned_to : existing.assigned_to,
        dueDate: data.due_date !== undefined ? data.due_date : existing.due_date,
        prevDueDate: existing.due_date,
        fields: data.fields ?? mergedFields,
        nextFollowUpAt: trackingPatch.next_follow_up_at,
        managerApprovalRequired:
          trackingPatch.manager_approval_required ?? existing.manager_approval_required,
        managerReviewStatus:
          data.manager_review_status ?? trackingPatch.manager_review_status ?? existing.manager_review_status,
      });
    }

    if (reopenedIncrement) {
      data.reopened_count = { increment: 1 };
    }

    const updated = await prisma.ticket.update({ where: { id }, data });
    const actor = user?.display_name || "system";

    if (data.assigned_to && data.assigned_to !== existing.assigned_to) {
      console.log(`[notification] assignment changed ticket=${id} ${existing.assigned_to} -> ${data.assigned_to}`);
      const email = await resolveAssigneeEmail(data.assigned_to);
      if (email) {
        notifyTicketAssigned(email, { ...existing, ...updated, assigned_to: data.assigned_to }, actor).catch((err) =>
          console.error(`[notification] FAILED ticket-assigned email: ${err.message}`)
        );
      } else {
        console.log(`[notification] skip assignment email for ${data.assigned_to}`);
      }
    }

    if (data.stage_index !== undefined && data.stage_index !== existing.stage_index) {
      const stages = (await prisma.pipeline.findUnique({
        where: { id: existing.pipeline_id },
        select: { stages: true },
      }))?.stages as any[] | undefined;
      const addressee = data.assigned_to ?? existing.assigned_to;
      const email = await resolveAssigneeEmail(addressee);
      if (email) {
        const prevStage = stages?.[existing.stage_index] ?? String(existing.stage_index);
        const newStage = stages?.[data.stage_index] ?? String(data.stage_index);
        console.log(`[notification] status changed ticket=${id} ${prevStage} -> ${newStage} notify=${email}`);
        notifyTicketStatusUpdated(email, { ...existing, ...updated }, newStage, prevStage, actor).catch((err) =>
          console.error(`[notification] FAILED status-update email: ${err.message}`)
        );
      } else {
        console.log(`[notification] status changed ticket=${id} but no resolvable assignee, skipping email`);
      }
    }

    return updated;
  },
  updateChecklist: (id: string, checklist: any) =>
    prisma.ticket.update({ where: { id }, data: { checklist } }),
  delete: async (id: string) => {
    await prisma.note.deleteMany({ where: { ticket_id: id } });
    return prisma.ticket.delete({ where: { id } });
  },
};
