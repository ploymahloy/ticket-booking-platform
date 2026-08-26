import { createApp } from "./app.ts";
import { env } from "./config/env.ts";
import {
  ensureKeyspaceNotifications,
  startHoldExpiryListener,
  startHoldReconcileWorker,
  stopHoldExpiryListener,
  stopHoldReconcileWorker,
} from "./lib/holdExpiry.ts";
import { prisma } from "./lib/prisma.ts";
import { connectRedis, disconnectRedis } from "./lib/redis.ts";

const app = createApp();

const start = async () => {
  try {
    await prisma.$connect();
    await connectRedis();
    await ensureKeyspaceNotifications();
    await startHoldExpiryListener();
    startHoldReconcileWorker();

    app.listen(env.PORT, () => {
      console.log(`Server listening on port ${env.PORT}`);
    });
  } catch (err) {
    console.error("Failed to start server:", err);
    process.exit(1);
  }
};

const shutdown = async () => {
  stopHoldReconcileWorker();
  await stopHoldExpiryListener();
  await disconnectRedis();
  await prisma.$disconnect();
  process.exit(0);
};

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

void start();
