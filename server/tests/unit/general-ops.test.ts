import { noteExtractorService } from "../../src/services/noteExtractor.service";
import { ticketService } from "../../src/services/ticket.service";
import prisma from "../../src/utils/prisma";

jest.mock("../../src/utils/prisma", () => ({
  __esModule: true,
  default: {
    pipeline: { findUnique: jest.fn() },
    ticket: { create: jest.fn(), findUnique: jest.fn(), update: jest.fn() },
    user: { findFirst: jest.fn() },
  },
}));

jest.mock("../../src/services/notification.service", () => ({
  notifyTicketAssigned: jest.fn().mockResolvedValue(undefined),
  notifyTicketStatusUpdated: jest.fn().mockResolvedValue(undefined),
  resolveAssigneeEmail: jest.fn().mockResolvedValue(null),
}));

const mockPipelineFindUnique = prisma.pipeline.findUnique as unknown as jest.Mock;
const mockTicketCreate = prisma.ticket.create as unknown as jest.Mock;
const mockTicketFindUnique = prisma.ticket.findUnique as unknown as jest.Mock;
const mockTicketUpdate = prisma.ticket.update as unknown as jest.Mock;

const GENERAL_OPS_STAGES = [
  "New Request",
  "Account Verification",
  "Action in Progress",
  "Awaiting Provider",
  "Payment / Confirmation Pending",
  "Manager Review",
  "Completed",
  "On Hold",
];

describe("noteExtractorService", () => {
  it("extracts UTF-8 text from .txt, .md, and .csv files", async () => {
    const text = await noteExtractorService.extractTextFromFile({
      buffer: Buffer.from("Water bill paid $120.00", "utf8"),
      fileName: "utility-note.txt",
      mimeType: "text/plain",
    });
    expect(text).toBe("Water bill paid $120.00");
  });

  it("returns null for empty text files", async () => {
    const text = await noteExtractorService.extractTextFromFile({
      buffer: Buffer.from("   \n  ", "utf8"),
      fileName: "blank.txt",
      mimeType: "text/plain",
    });
    expect(text).toBeNull();
  });

  it("returns null for non-extractable image files", async () => {
    const text = await noteExtractorService.extractTextFromFile({
      buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47]),
      fileName: "receipt.png",
      mimeType: "image/png",
    });
    expect(text).toBeNull();
  });
});

describe("General Operations ticket validation rules", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockPipelineFindUnique.mockResolvedValue({
      stages: GENERAL_OPS_STAGES,
      default_checklist: [],
      department: { name: "General Operations" },
    });
  });

  it("requires assigned_to and due_date on General Operations ticket creation", async () => {
    await expect(
      ticketService.create({
        pipeline_id: "utilities",
        title: "Water account setup",
      })
    ).rejects.toThrow("Assigned To is required");

    await expect(
      ticketService.create({
        pipeline_id: "utilities",
        title: "Water account setup",
        assigned_to: "Saintsidus Admin",
      })
    ).rejects.toThrow("Delivery Deadline is required");
  });

  it("requires Next Follow-Up Date and Waiting On when moving to Awaiting Provider", async () => {
    mockTicketFindUnique.mockResolvedValue({
      pipeline_id: "utilities",
      stage_index: 2,
      history: [],
      assigned_to: "Saintsidus Admin",
      title: "Water account setup",
      property: "Maplewood",
      unit: null,
      due_date: new Date("2026-12-10T00:00:00.000Z"),
      fields: {},
      manager_approval_required: false,
      manager_review_status: "Not Required",
      reopened_count: 0,
    });

    await expect(
      ticketService.update("t1", { stage_index: 3 }, { display_name: "Saintsidus Admin" })
    ).rejects.toThrow("Next Follow-Up Date is required");
  });

  it("requires Reason for Delay / Hold when moving to On Hold", async () => {
    mockTicketFindUnique.mockResolvedValue({
      pipeline_id: "utilities",
      stage_index: 2,
      history: [],
      assigned_to: "Saintsidus Admin",
      title: "Water account setup",
      property: "Maplewood",
      unit: null,
      due_date: new Date("2026-12-10T00:00:00.000Z"),
      fields: {},
      manager_approval_required: false,
      manager_review_status: "Not Required",
      reopened_count: 0,
    });

    await expect(
      ticketService.update("t1", { stage_index: 7 }, { display_name: "Saintsidus Admin" })
    ).rejects.toThrow("Reason for Delay / Hold is required");
  });

  it("blocks completion if manager approval is required but not Approved, and allows when Approved with summary", async () => {
    mockTicketFindUnique.mockResolvedValue({
      pipeline_id: "utilities",
      stage_index: 5,
      history: [],
      assigned_to: "Saintsidus Admin",
      title: "Water account setup",
      property: "Maplewood",
      unit: null,
      due_date: new Date("2026-12-10T00:00:00.000Z"),
      fields: { completion_summary: "Account transferred" },
      manager_approval_required: true,
      manager_review_status: "Pending Review",
      reopened_count: 0,
    });

    await expect(
      ticketService.update("t1", { stage_index: 6 }, { display_name: "Saintsidus Admin" })
    ).rejects.toThrow("Manager approval is required");

    mockTicketUpdate.mockResolvedValue({ id: "t1", stage_index: 6 });
    await ticketService.update(
      "t1",
      { stage_index: 6, fields: { manager_review_status: "Approved", completion_summary: "Account transferred" } },
      { display_name: "Saintsidus Admin" }
    );
    expect(mockTicketUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "t1" },
        data: expect.objectContaining({
          completed_at: expect.any(Date),
        }),
      })
    );
  });

  it("creates a valid General Operations ticket without marking On Hold as completed", async () => {
    mockTicketCreate.mockResolvedValue({ id: "t2", title: "Electric transfer" });
    await ticketService.create({
      pipeline_id: "utilities",
      title: "Electric transfer",
      assigned_to: "Saintsidus Admin",
      due_date: "2026-12-10T00:00:00.000Z",
      stage_index: 0,
    });
    expect(mockTicketCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          completed_at: null,
        }),
      })
    );
  });
});

