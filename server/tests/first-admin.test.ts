import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { after, before, test } from "node:test";
import { Api, PASSWORD, startApi } from "./helpers";

let api: Api;
before(async () => {
  api = await startApi("first_admin");
});
after(() => api.stop());

const deploy = (initial: string) => execFileSync("npx", ["tsx", "prisma/seed.ts"], { env: { ...process.env, ADMIN_INITIAL_PASSWORD: initial }, encoding: "utf8" });
const login = (password: string) => new api.Client().call("POST", "/auth/login", { username: "admin", password });

test("before the first sign-in, a corrected password works after the next deploy, even if locked out", async () => {
  for (let i = 0; i < 5; i++) await login("not-the-password");
  assert.equal((await login("first-password-1")).status, 429);
  const log = deploy(" corrected-password-2\n");
  assert.doesNotMatch(log, /corrected-password-2/);
  assert.equal((await login("first-password-1")).status, 401);
  assert.equal(await api.prisma.user.count(), 1);
  assert.equal((await login("corrected-password-2")).body.data.mustChangePassword, true);
});

test("after the first sign-in, the variable can no longer change anything", async () => {
  deploy("attacker-password-3");
  assert.equal((await login("attacker-password-3")).status, 401);
  await api.signIn("admin", "corrected-password-2");
  deploy("attacker-password-4");
  assert.equal((await login("attacker-password-4")).status, 401);
  assert.equal((await login(PASSWORD)).status, 200);
});
