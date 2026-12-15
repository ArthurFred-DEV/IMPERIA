import cors from "@fastify/cors";
import rateLimit from "@fastify/rate-limit";
import Fastify from "fastify";

import { env } from "./config/env.js";
import { eventRoutes } from "./modules/events/event.route.js";
import { benchmarkRoutes } from "./modules/benchmark/benchmark.route.js";
import { healthRoutes } from "./modules/health/health.route.js";
import { lawRoutes } from "./modules/laws/law.route.js";
import { outcomeRoutes } from "./modules/outcomes/outcome.route.js";
import { runRoutes } from "./modules/runs/run.route.js";
import { telemetryRoutes } from "./modules/telemetry/telemetry.route.js";
import { viceRoutes } from "./modules/vice/vice.route.js";
import { worldRoutes } from "./modules/world/world.route.js";

export const buildApp = async () => {
  const app = Fastify({
    logger: {
      level: env.LOG_LEVEL
    }
  });

  await app.register(cors, {
    origin: true,
    credentials: true
  });

  await app.register(rateLimit, {
    max: 120,
    timeWindow: "1 minute"
  });

  await app.register(healthRoutes, { prefix: "/api/health" });
  await app.register(benchmarkRoutes, { prefix: "/api/benchmarks" });
  await app.register(worldRoutes, { prefix: "/api/world" });
  await app.register(lawRoutes, { prefix: "/api/law" });
  await app.register(outcomeRoutes, { prefix: "/api/outcome" });
  await app.register(runRoutes, { prefix: "/api/runs" });
  await app.register(eventRoutes, { prefix: "/api/event" });
  await app.register(viceRoutes, { prefix: "/api/vice" });
  await app.register(telemetryRoutes, { prefix: "/api/telemetry" });

  return app;
};
