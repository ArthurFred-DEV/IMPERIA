import { createClient } from "redis";

import { env } from "../config/env.js";

let redisClient: ReturnType<typeof createClient> | undefined;

export const getRedisClient = () => {
  if (!redisClient) {
    redisClient = createClient({ url: env.REDIS_URL });
    redisClient.on("error", () => {
      // Redis e opcional no bootstrap inicial.
    });
  }

  return redisClient;
};

export const ensureRedisConnection = async () => {
  const client = getRedisClient();

  if (!client.isOpen) {
    await client.connect();
  }

  return client;
};
