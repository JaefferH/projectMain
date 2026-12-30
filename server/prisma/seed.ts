import { prisma } from "../src/config/prisma";
import { seedFirstAdmin } from "./seeds/admin.seed";
import { seedOrganization } from "./seeds/organization.seed";
import { seedAccessControl } from "./seeds/permission.seed";

/** Safe to run on every deploy: it only adds what is missing and never adds sample records. */
async function main() {
  await seedAccessControl(prisma);
  const { organization, branch } = await seedOrganization(prisma);
  await seedFirstAdmin(prisma, organization.id, branch.id);
}

main()
  .catch((error) => {
    console.error("Seed failed:", error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
