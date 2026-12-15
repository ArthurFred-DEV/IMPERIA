import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";

import { benchmarkService } from "./benchmark.service.js";

const paramsSchema = z.object({ jobId: z.string().cuid() });

export const benchmarkRoutes: FastifyPluginAsync = async (app) => {
  app.post("/", async (request, reply) => {
    const body = request.body as { seedCount?: number; arms?: string[]; seedStart?: number } | undefined;
    const count = body?.seedCount ? Math.min(50, Math.max(1, body.seedCount)) : 50;
    return reply.code(202).send(await benchmarkService.queue(count, body?.arms, body?.seedStart ?? 1));
  });

  app.post("/:jobId/start", async (request, reply) => {
    const jobId = paramsSchema.parse(request.params).jobId;
    void benchmarkService.execute(jobId);
    return reply.code(202).send({ id: jobId, status: "RUNNING" });
  });

  app.get("/calibration-sample", async (request, reply) => {
    const query = request.query as { count?: string };
    const count = query.count ? Math.min(100, Math.max(5, Number.parseInt(query.count, 10))) : 30;
    return reply.send(await benchmarkService.getCalibrationSample(count));
  });
};
