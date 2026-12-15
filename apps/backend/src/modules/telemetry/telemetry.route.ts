import type { FastifyPluginAsync } from "fastify";
import type { Prisma } from "@prisma/client";
import { z } from "zod";

import { prisma } from "../../lib/prisma.js";

const telemetrySchema = z.object({
  sessionId: z.string().min(1),
  eventName: z.string().min(1),
  payload: z.record(z.unknown()).optional()
});

export const telemetryRoutes: FastifyPluginAsync = async (app) => {
  app.post("/", async (request, reply) => {
    const payload = telemetrySchema.parse(request.body);

    await prisma.telemetryEvent.create({
      data: {
        sessionId: payload.sessionId,
        eventName: payload.eventName,
        payload: payload.payload as Prisma.InputJsonValue | undefined
      }
    });

    return reply.code(201).send({ ok: true });
  });
};
