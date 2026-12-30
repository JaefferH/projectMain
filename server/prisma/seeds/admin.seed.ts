import { PrismaClient } from "@prisma/client";
import { hashPassword } from "../../src/config/bcrypt";
import { password, username } from "../../src/portal/common";

/**
 * Creates the first administrator. There is no built-in password: without ADMIN_INITIAL_PASSWORD nothing happens.
 * Until that person has signed in for the first time, a changed ADMIN_INITIAL_PASSWORD replaces the old one,
 * so a mistyped password is fixed by correcting the variable and deploying again. After that it is ignored.
 */
export async function seedFirstAdmin(prisma: PrismaClient, organizationId: string, branchId: string) {
  const admins = await prisma.user.findMany({ where: { role: { some: { role: { name: { in: ["SUPER_ADMIN", "ADMIN"] } } } } } });
  const [first] = admins;
  const unused = admins.length === 1 && !first.lastLoginAt && !first.passwordChangedAt && first.mustChangePassword;
  if (first && !unused) return console.log("An administrator already exists and has signed in. ADMIN_INITIAL_PASSWORD is ignored.");
  // Pasted values often carry a space or line break that nobody can see.
  const initial = process.env.ADMIN_INITIAL_PASSWORD?.trim();
  if (!initial) return console.log(first ? "An administrator already exists." : "No administrator yet. Set ADMIN_INITIAL_PASSWORD and run this again to create one.");
  const check = password.safeParse(initial);
  if (!check.success) throw new Error(`ADMIN_INITIAL_PASSWORD ${check.error.issues[0].message}`);
  if (first) {
    // The condition is repeated here in case that person signs in at this very moment.
    const { count } = await prisma.user.updateMany({ where: { id: first.id, lastLoginAt: null, passwordChangedAt: null }, data: { passwordHash: await hashPassword(check.data) } });
    if (count) await prisma.loginThrottle.deleteMany();
    return console.log(count ? `The first administrator, "${first.username}", has not signed in yet. The password is now the current ADMIN_INITIAL_PASSWORD.` : "The administrator has just signed in. Nothing was changed.");
  }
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
