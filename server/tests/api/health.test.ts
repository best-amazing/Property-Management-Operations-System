import express from "express";
import request from "supertest";
import prisma from "../../src/utils/prisma";
import healthRouter from "../../src/api/health";

jest.mock("../../src/utils/prisma", () => ({
  __esModule: true,
  default: { $queryRaw: jest.fn() },
}));

const app = express();
app.use("/health", healthRouter);
const queryRaw = prisma.$queryRaw as unknown as jest.Mock;

describe("Health routes", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("retries transient database failures before returning ok", async () => {
    queryRaw
      .mockRejectedValueOnce(new Error("cold start"))
      .mockRejectedValueOnce(new Error("connection reset"))
      .mockResolvedValueOnce([{ 1: 1 }]);

    const res = await request(app).get("/health/db");

    expect(res.status).toBe(200);
    expect(res.body.status).toBe("ok");
    expect(queryRaw).toHaveBeenCalledTimes(3);
  });

  it("returns 503 when the database stays unreachable", async () => {
    queryRaw.mockRejectedValue(new Error("database down"));

    const res = await request(app).get("/health/db");

    expect(res.status).toBe(503);
    expect(res.body.status).toBe("error");
    expect(queryRaw).toHaveBeenCalledTimes(3);
  });

  it("answers the liveness route without touching the database", async () => {
    const res = await request(app).get("/health");

    expect(res.status).toBe(200);
    expect(res.body.status).toBe("ok");
    expect(queryRaw).not.toHaveBeenCalled();
  });
});
