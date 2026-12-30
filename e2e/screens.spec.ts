import { type APIRequestContext, type Browser, expect, test } from '@playwright/test';

// Opens every screen of every role at phone, tablet and desktop sizes, with enough records to fill the tables.
const PASSWORD = 'my-own-password-1';
const headers = { 'X-Requested-With': 'portal' };
type Row = { id: string; username: string; password: string; name: string };
const logins: Record<string, { username: string; password: string }> = { admin: { username: 'admin', password: PASSWORD } };

async function send(api: APIRequestContext, method: string, path: string, data: unknown) {
  const res = await api.fetch(`/api${path}`, { method, headers, data });
  const body = await res.json();
  expect(res.ok(), `${method} ${path}: ${body.message}`).toBe(true);
  return body.data;
}

test.beforeAll(async ({ playwright, baseURL }) => {
  test.setTimeout(60_000);
  const api = await playwright.request.newContext({ baseURL });
  const first = await api.post('/api/auth/login', { headers, data: { username: 'admin', password: 'first-admin-pw1' } });
  if (first.ok()) await send(api, 'POST', '/auth/change-password', { currentPassword: 'first-admin-pw1', newPassword: PASSWORD });
  else await send(api, 'POST', '/auth/login', logins.admin);

  const load = async () => (await (await api.get('/api/portal/data')).json()).data;
  let data = await load();
  if (!data.term) {
    await send(api, 'POST', '/portal/years', { name: '2026/2027', startDate: '2026-09-01', endDate: '2027-08-31' });
    data = await load();
    await send(api, 'POST', '/portal/terms', { yearId: data.years[0].id, name: 'Semester 1', type: 'SEMESTER_1', startDate: '2026-09-01', endDate: '2027-01-31' });
    data = await load();
    if (!data.term) await send(api, 'POST', `/portal/terms/${data.years[0].terms[0].id}/activate`, {});
  }
  const teacher = await send(api, 'POST', '/portal/teachers', { fullName: 'Khadija Abdurrahman Seid', fathersName: 'Abdurrahman', nationalId: `N${Date.now()}`, baseSalary: 9500, phone: '+251911000000' });
  const section = String(Date.now()).slice(-5);
  await send(api, 'POST', '/portal/classes', { grade: 'Hifz', section, capacity: 30 });
  data = await load();
  const cls = data.classes.find((c: { name: string }) => c.name.includes(section));
  const teacherRow = data.teachers.find((t: Row & { username: string }) => t.username === (teacher.credentials ?? teacher).username);
  for (const name of ['Quran Recitation and Memorisation', 'Arabic', 'Seerah']) await send(api, 'POST', '/portal/courses', { name, classId: cls.id, teacherId: teacherRow.id, schedule: 'Mon and Wed, 4:00 PM', room: 'Hall 2' });
  let student;
  for (let i = 1; i <= 14; i++) student = await send(api, 'POST', '/portal/students', { fullName: `Abdulkerim Mohammed Nuru ${i}`, fathersName: 'Mohammed', classId: cls.id, leadTeacherId: teacherRow.id, totalFee: 1500, guardian: { name: 'Mohammed Nuru', relationship: 'Father', phone: '+251911223344' } });
  for (const [role, made] of [['teacher', teacher], ['student', student]]) {
    const { username, password } = made.credentials ?? made;
    logins[role as string] = { username, password: PASSWORD };
    const own = await playwright.request.newContext({ baseURL });
    await send(own, 'POST', '/auth/login', { username, password });
    await send(own, 'POST', '/auth/change-password', { currentPassword: password, newPassword: PASSWORD });
  }
});

async function signIn(browser: Browser, role: string, width: number) {
  const context = await browser.newContext({ viewport: { width, height: 850 }, reducedMotion: 'reduce' });
  await send(context.request, 'POST', '/auth/login', logins[role]);
  const page = await context.newPage();
  await page.goto('/portal');
  return page;
}

for (const width of [390, 820, 1024, 1440]) {
  test(`every screen fits at ${width}px`, async ({ browser }) => {
    test.setTimeout(60_000);
    for (const role of ['admin', 'teacher', 'student']) {
      const page = await signIn(browser, role, width);
      const problems: string[] = [];
      page.on('pageerror', (e) => problems.push(e.message));
      page.on('console', (m) => m.type() === 'error' && !/Failed to load resource|ERR_/.test(m.text()) && problems.push(m.text()));
      const nav = page.getByRole('navigation', { name: 'Portal' });
      const menu = page.getByRole('button', { name: 'Menu', exact: true });
      await expect(menu).toBeVisible();
      const drawer = (await menu.getAttribute('aria-expanded')) === 'false';
      if (drawer) await menu.click();
      const labels = [...(await nav.getByRole('button').allInnerTexts()), 'Account Settings'];
      for (const [i, label] of labels.entries()) {
        if (drawer && i) await menu.click();
        await page.getByRole('complementary').getByRole('button', { name: label, exact: true }).click();
        if (drawer) await expect(nav).toHaveCount(0);
        await expect(page.getByRole('main').getByRole('heading').first(), label).toBeVisible();
        await expect(page.getByRole('main').getByText('Loading'), label).toHaveCount(0);
        const spill = await page.evaluate(() => {
          const m = document.querySelector('main')!;
          return Math.max(m.scrollWidth - m.clientWidth, document.documentElement.scrollWidth - innerWidth);
        });
        expect.soft(spill, `${role} ${label} at ${width}px scrolls sideways`).toBeLessThanOrEqual(1);
        if (process.env.E2E_SHOTS) await page.screenshot({ path: `${process.env.E2E_SHOTS}/${role}-${width}-${String(i).padStart(2, '0')}.png` });
      }
      expect(problems, role).toEqual([]);
      await page.context().close();
    }
  });
}

test('the menu follows the chosen language and direction', async ({ browser }) => {
  const page = await signIn(browser, 'admin', 1440);
  await page.getByLabel('Language').selectOption('ar');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.getByRole('button', { name: 'المواد', exact: true })).toBeVisible();
  if (process.env.E2E_SHOTS) await page.screenshot({ path: `${process.env.E2E_SHOTS}/arabic.png` });
  await page.getByLabel('Language').selectOption('am');
  await expect(page.getByRole('button', { name: 'ኮርሶች', exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: 'ኮርሶች', exact: true })).toBeVisible();
});
