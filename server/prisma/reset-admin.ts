import { hashPassword } from "../src/config/bcrypt";
import { prisma } from "../src/config/prisma";
import { temporaryPassword } from "../src/portal/common";

/** For an administrator who is locked out: npm run admin:reset -- <username> */
async function main() {
  const username = process.argv[2]?.trim().toLowerCase();
  if (!username) throw new Error("Usage: npm run admin:reset -- <username>");
  const user = await prisma.user.findFirst({ where: { username, role: { some: { role: { name: { in: ["ADMIN", "SUPER_ADMIN"] } } } } } });
  if (!user) throw new Error(`No administrator is called "${username}".`);
  const password = temporaryPassword();
  await prisma.$transaction([
    prisma.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(password), mustChangePassword: true, isActive: true } }),
    prisma.userProfile.updateMany({ where: { userId: user.id }, data: { isActive: true } }),
    prisma.userSession.deleteMany({ where: { userId: user.id } }),
  ]);
  console.log(`Temporary password for ${username}: ${password}`);
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
