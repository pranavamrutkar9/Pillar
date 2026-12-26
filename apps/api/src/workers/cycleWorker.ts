import { Worker } from "bullmq";
import { redis } from "../lib/redis.js";
import { DEFAULT_WORKER_OPTIONS } from "../lib/workerOptions.js";

export const cycleWorker = new Worker(
  "pillar-cycle",
  async (_job) => {
    // Carry-forward runs atomically inside cycleService.completeCycle;
    // keep this worker shell ready for future async cycle jobs.
  },
  { connection: redis as any, ...DEFAULT_WORKER_OPTIONS }
);

cycleWorker.on("error", (err: any) => {
  if (
    err.code === "ECONNRESET" ||
    err.code === "ECONNABORTED" ||
    (err.message &&
      (err.message.includes("ECONNRESET") || err.message.includes("ECONNABORTED")))
  ) {
    return;
  }
  console.error("[CycleWorker Error]", err);
});
