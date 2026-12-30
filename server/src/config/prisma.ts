import { PrismaClient } from "@prisma/client";

declare global {
  // eslint-disable-next-line no-var
  var prisma: PrismaClient | undefined;
}

// One client per process: serverless instances and dev reloads must not open a new pool each time.
export const prisma =
  global.prisma ??
  new PrismaClient({
    log: ["error"],
    transactionOptions: { maxWait: 10000, timeout: 20000 },
  });

global.prisma = prisma;
