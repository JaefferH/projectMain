import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { PrismaClient } from "@prisma/client";

/**
 * Tests run against a real PostgreSQL server. Each file creates its own new database and removes only that one,
 * so no existing database is ever touched. TEST_DATABASE_URL must be allowed to create databases.
 */
const serverUrl = process.env.TEST_DATABASE_URL ?? "postgresql://postgres@localhost:55432/postgres";

export type Reply = { status: number; body: any; headers: Headers };
export const PASSWORD = "correct-horse-1";

export async function startApi(name: string, env: Record<string, string> = {}) {
  const database = `school_test_${name}_${Date.now()}`;
  const url = new URL(serverUrl);
  url.pathname = `/${database}`;
  const control = new PrismaClient({ datasourceUrl: serverUrl });
  await control.$executeRawUnsafe(`CREATE DATABASE "${database}"`);
  Object.assign(process.env, { TELEGRAM_BOT_TOKEN: "", TELEGRAM_WEBHOOK_SECRET: "", REDIS_URL: "", ...env, DATABASE_URL: url.href, ADMIN_INITIAL_PASSWORD: "first-password-1", ADMIN_USERNAME: "admin" });
  const run = (...args: string[]) => execFileSync("npx", args, { env: process.env, stdio: "pipe" });
  run("prisma", "migrate", "deploy");
  run("tsx", "prisma/seed.ts");

  const { default: app } = await import("../src/app");
  const { prisma } = await import("../src/config/prisma");
  const server: Server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  class Client {
    cookie = "";
    async call(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<Reply> {
      const res = await fetch(`${origin}/api${path}`, {
        method,
        headers: { "Content-Type": "application/json", "X-Requested-With": "portal", Cookie: this.cookie, ...headers },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const set = res.headers.get("set-cookie");
      if (set) this.cookie = set.split(";")[0];
      const text = await res.text();
      return { status: res.status, body: text ? JSON.parse(text) : null, headers: res.headers };
    }
    get = (path: string) => this.call("GET", path);
    /** Sends a request that must succeed and returns its data. */
    async ok(method: string, path: string, body?: unknown) {
      const r = await this.call(method, path, body);
      assert.ok(r.status < 300, `${method} ${path} -> ${r.status} ${JSON.stringify(r.body)}`);
      return r.body.data;
    }
    /** Sends a request that must be refused with this status. */
    async no(status: number, method: string, path: string, body?: unknown): Promise<string> {
      const r = await this.call(method, path, body);
      assert.equal(r.status, status, `${method} ${path} -> ${r.status} ${JSON.stringify(r.body)}`);
      assert.equal(r.body.success, false);
      return r.body.message;
    }
    data = () => this.ok("GET", "/portal/data");
  }

  /** Signs in; an account still on its temporary password chooses a new one, as the real screens require. */
  async function signIn(username: string, password: string) {
    const c = new Client();
    const me = await c.ok("POST", "/auth/login", { username, password });
    if (me.mustChangePassword) await c.ok("POST", "/auth/change-password", { currentPassword: password, newPassword: PASSWORD });
    return c;
  }

  return {
    prisma,
    origin,
    Client,
    signIn,
    stop: async () => {
      await prisma.$disconnect();
      await control.$executeRawUnsafe(`DROP DATABASE "${database}"`);
      await control.$disconnect();
      server.closeAllConnections();
      await new Promise((r) => server.close(r));
    },
  };
}

export type Api = Awaited<ReturnType<typeof startApi>>;
export type Client = InstanceType<Api["Client"]>;

export const newStudent = (classId: string, extra: object = {}) => ({
  fullName: "Amina Yusuf",
  fathersName: "Yusuf Ali",
  gender: "FEMALE",
  classId,
  totalFee: 1000,
  guardian: { name: "Yusuf Ali", relationship: "Father", phone: "+251911000001" },
  ...extra,
});

let serial = 0;
export const newTeacher = (extra: object = {}) => ({ fullName: "Ustaz Bilal", fathersName: "Omar", nationalId: `NID-${++serial}`, baseSalary: 5000, ...extra });

/** An admin with a year, two terms, two classes and two teachers. */
export async function school(api: Api) {
  const admin = await api.signIn("admin", "first-password-1");
  let years = await admin.ok("POST", "/portal/years", { name: "2026/2027", startDate: "2026-09-01", endDate: "2027-07-01" });
  const yearId = years[0].id;
  await admin.ok("POST", "/portal/terms", { yearId, name: "Semester 1", type: "SEMESTER_1", startDate: "2026-09-01", endDate: "2027-01-31" });
  years = await admin.ok("POST", "/portal/terms", { yearId, name: "Semester 2", type: "SEMESTER_2", startDate: "2027-02-01", endDate: "2027-07-01" });
  await admin.ok("POST", "/portal/classes", { grade: "Grade 1", section: "A" });
  const classes = await admin.ok("POST", "/portal/classes", { grade: "Grade 1", section: "B" });
  const [a, b] = classes;
  const t1 = await admin.ok("POST", "/portal/teachers", newTeacher({ fullName: "Teacher One" }));
  const t2 = await admin.ok("POST", "/portal/teachers", newTeacher({ fullName: "Teacher Two" }));
  return { admin, yearId, terms: years[0].terms, a, b, t1, t2 };
}
