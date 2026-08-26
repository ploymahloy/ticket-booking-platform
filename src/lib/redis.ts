import { createClient, type RedisClientType } from "redis";
import { env } from "../config/env.ts";

export type RedisClient = RedisClientType;

let commandClient: RedisClient | null = null;
let subscriberClient: RedisClient | null = null;

export const getRedis = (): RedisClient => {
  if (!commandClient) {
    throw new Error("Redis command client is not connected");
  }
  return commandClient;
};

export const getRedisSubscriber = (): RedisClient => {
  if (!subscriberClient) {
    throw new Error("Redis subscriber client is not connected");
  }
  return subscriberClient;
};

export const connectRedis = async (): Promise<void> => {
  if (commandClient?.isOpen && subscriberClient?.isOpen) {
    return;
  }

  commandClient = createClient({ url: env.REDIS_URL });
  subscriberClient = createClient({ url: env.REDIS_URL });

  commandClient.on("error", (err) => {
    console.error("Redis command client error:", err);
  });
  subscriberClient.on("error", (err) => {
    console.error("Redis subscriber client error:", err);
  });

  await Promise.all([commandClient.connect(), subscriberClient.connect()]);
};

export const disconnectRedis = async (): Promise<void> => {
  const closers: Promise<unknown>[] = [];

  if (commandClient?.isOpen) {
    closers.push(commandClient.quit());
  }
  if (subscriberClient?.isOpen) {
    closers.push(subscriberClient.quit());
  }

  await Promise.all(closers);
  commandClient = null;
  subscriberClient = null;
};
