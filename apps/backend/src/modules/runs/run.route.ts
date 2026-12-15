import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";

import { runService } from "./run.service.js";

const createSchema = z.object({ scenarioId: z.enum(["BASE", "GEADA", "FRONTEIRA"]), ragMode: z.enum(["NO_RAG", "SHAM_RAG", "RAG"]), seed: z.number().int().nonnegative(), repair: z.boolean().optional() });
const decisionSchema = z.object({ decision: z.enum(["APPROVE", "NEGOTIATE", "REJECT"]) });
const paramsSchema = z.object({ runId: z.string().cuid() });

export const runRoutes: FastifyPluginAsync = async (app) => {
  app.post("/", async (request, reply) => reply.code(201).send(await runService.create({ ...createSchema.parse(request.body), probe: false })));
  app.get("/:runId", async (request) => runService.getSnapshot(paramsSchema.parse(request.params).runId));
  app.post("/:runId/proposal", async (request) => runService.proposal(paramsSchema.parse(request.params).runId));
  app.post("/:runId/decision", async (request) => runService.decide(paramsSchema.parse(request.params).runId, decisionSchema.parse(request.body)));
};
