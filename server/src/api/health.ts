import { Router } from "express";
import prisma from "../utils/prisma";

const healthRouter = Router();

/**
 * GET /health/db
 * Pings the database with a lightweight query to prevent the connection from
 * going idle on free-tier hosts (e.g. Render, Neon, Supabase).
 * Hit this endpoint from an external cron service such as cron-job.org or
 * UptimeRobot every ~10 minutes:
 *   https://property-management-operations-system.onrender.com/health/db
 */

const MAX_DB_ATTEMPTS = 3;
const DB_PING_TIMEOUT_MS = 5000;

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  return Promise.race([
    promise,
    new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error(`Database ping timed out after ${ms}ms`)), ms);
    }),
  ]).finally(() => clearTimeout(timer));
}

async function pingDatabase() {
  let lastError: unknown;
  for (let attempt = 1; attempt <= MAX_DB_ATTEMPTS; attempt++) {
    try {
      await withTimeout(prisma.$queryRaw`SELECT 1`, DB_PING_TIMEOUT_MS);
      return;
    } catch (error) {
      lastError = error;
      if (attempt < MAX_DB_ATTEMPTS) {
        console.warn(`[health/db] Attempt ${attempt}/${MAX_DB_ATTEMPTS} failed, retrying: ${(error as Error).message}`);
        await new Promise(resolve => setTimeout(resolve, attempt * 500));
      }
    }
  }
  throw lastError;
}

healthRouter.get("/", (_req, res) => {
  res.json({ status: "ok", timestamp: new Date().toISOString() });
});

healthRouter.get("/db", async (_req, res) => {
  try {
    await pingDatabase();
    res.json({ status: "ok", timestamp: new Date().toISOString() });
  } catch (error) {
    console.error("[health/db] Database ping failed:", error);
    res.status(503).json({ status: "error", message: "Database unreachable" });
  }
});

export default healthRouter;
