import { PrismaClient } from "@prisma/client";
import { hashPassword } from "../../src/config/bcrypt";
import { password, username } from "../../src/portal/common";

/**
 * Creates the first administrator, once. There is no built-in password: without ADMIN_INITIAL_PASSWORD
 * nothing is created, and it is ignored as soon as any administrator exists.
 */
export async function seedFirstAdmin(prisma: PrismaClient, organizationId: string, branchId: string) {
  const existing = await prisma.user.findFirst({ where: { role: { some: { role: { name: "SUPER_ADMIN" } } } } });
  if (existing) return console.log("An administrator already exists.");
  if (!process.env.ADMIN_INITIAL_PASSWORD) {
    return console.log("No administrator yet. Set ADMIN_INITIAL_PASSWORD and run this again to create one.");
  }
  const check = password.safeParse(process.env.ADMIN_INITIAL_PASSWORD);
  if (!check.success) throw new Error(`ADMIN_INITIAL_PASSWORD ${check.error.issues[0].message}`);
  const name = username.parse(process.env.ADMIN_USERNAME || "admin");
  const role = await prisma.role.findUniqueOrThrow({ where: { name: "SUPER_ADMIN" } });
  await prisma.user.create({
    data: {
      organizationId,
      branchId,
      username: name,
      passwordHash: await hashPassword(check.data),
      mustChangePassword: true,
      role: { create: { roleId: role.id } },
      profile: { create: { branchId, employeeNumber: "ADM-001", fullName: "System Administrator", fathersName: "-" } },
    },
  });
  console.log(`Created the first administrator, "${name}". The password must be changed at first sign-in.`);
}
