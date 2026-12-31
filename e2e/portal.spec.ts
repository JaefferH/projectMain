import { type Browser, type Page, expect, test } from '@playwright/test';

// One school, from an empty database to a closed term. Each step depends on the one before.
test.describe.configure({ mode: 'serial' });

const PASSWORD = 'my-own-password-1';
const accounts: Record<string, { username: string; password: string }> = {};
const pages: Record<string, Page> = {};
const problems: string[] = [];

async function newPage(browser: Browser, name: string) {
  const page = await (await browser.newContext()).newPage();
  page.on('pageerror', (e) => problems.push(`${name}: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && !/Failed to load resource|ERR_/.test(m.text()) && problems.push(`${name}: ${m.text()}`));
  return page;
}
async function fillLogin(page: Page, username: string, password: string) {
  await page.getByLabel('Username').fill(username);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
}
/** First sign-in with the temporary password, then the person's own password. */
async function firstSignIn(browser: Browser, name: string) {
  const page = await newPage(browser, name);
  await page.goto('/portal');
  await fillLogin(page, accounts[name].username, accounts[name].password);
  await expect(page.getByText('temporary password')).toBeVisible();
  await page.getByLabel('Current password').fill(accounts[name].password);
  await page.getByLabel(/^New password( \*)?$/).fill(PASSWORD);
  await page.getByLabel(/^New password again/).fill(PASSWORD);
  await page.getByRole('button', { name: 'Change password' }).click();
  await expect(page.getByRole('navigation', { name: 'Portal' })).toBeVisible();
  accounts[name].password = PASSWORD;
  pages[name] = page;
  return page;
}
const go = (page: Page, label: string) => page.getByRole('navigation', { name: 'Portal' }).getByRole('button', { name: label, exact: true }).click();
const dialog = (page: Page) => page.getByRole('dialog');
const row = (page: Page, text: string) => page.getByRole('row').filter({ hasText: text });
async function keepCredentials(page: Page, name: string) {
  accounts[name] = { username: await page.getByTestId('new-username').innerText(), password: await page.getByTestId('new-password').innerText() };
  await page.getByRole('dialog', { name: 'Sign-in details' }).getByRole('button', { name: 'Close' }).click();
  await expect(dialog(page)).toHaveCount(0);
}
async function registerStudent(page: Page, name: string, teacher: string) {
  await page.getByRole('button', { name: 'Register student' }).first().click();
  const d = dialog(page);
  await d.getByLabel(/^Full name/).fill(name);
  await d.getByLabel(/^Father's name/).fill('Father');
  const cls = d.getByLabel(/^Class \(/);
  await cls.selectOption(await cls.locator('option', { hasText: 'Grade 3' }).getAttribute('value'));
  if (teacher) await d.getByLabel(/^Personal teacher/).selectOption({ label: teacher });
  await d.getByLabel(/^Tuition fee/).fill('1500');
  await d.getByLabel(/^Guardian name/).fill(`Guardian of ${name}`);
  await d.getByRole('button', { name: 'Register student' }).click();
}

test('first administrator must choose a password; a wrong one is refused', async ({ browser }) => {
  accounts.admin = { username: 'admin', password: 'first-admin-pw1' };
  const page = await newPage(browser, 'stranger');
  await page.goto('/portal/admin/students');
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
  await fillLogin(page, 'admin', 'wrong-password');
  await expect(page.getByRole('alert')).toContainText(/incorrect|wrong/i);
  await page.context().close();
  await firstSignIn(browser, 'admin');
});

test('admin sets up the year, term, classes, teachers and courses', async () => {
  const p = pages.admin;
  await go(p, 'Academic Setup');
  await p.getByRole('button', { name: 'Add year' }).first().click();
  await dialog(p).getByLabel(/^Name/).fill('2026/2027');
  await dialog(p).getByLabel(/^Starts/).fill('2026-09-01');
  await dialog(p).getByLabel(/^Ends/).fill('2027-08-31');
  await dialog(p).getByRole('button', { name: 'Save' }).click();
  for (const [name, start, end] of [['Semester 1', '2026-09-01', '2027-01-31'], ['Semester 2', '2027-02-01', '2027-06-30']]) {
    await p.getByRole('button', { name: 'Add term' }).click();
    await dialog(p).getByLabel(/^Name/).fill(name);
    await dialog(p).getByLabel(/^Starts/).fill(start);
    await dialog(p).getByLabel(/^Ends/).fill(end);
    await dialog(p).getByRole('button', { name: 'Save' }).click();
    await expect(dialog(p)).toHaveCount(0);
  }
  const activate = row(p, 'Semester 1').getByRole('button', { name: 'Activate' });
  if (await activate.count()) await activate.click();
  await expect(p.locator('header').getByText('Semester 1')).toBeVisible();
  for (const [grade, section] of [['Grade 3', 'A'], ['Grade 4', 'B']]) {
    await p.getByRole('button', { name: 'Add class' }).click();
    await dialog(p).getByLabel(/^Grade or level/).fill(grade);
    await dialog(p).getByLabel(/^Section/).fill(section);
    await dialog(p).getByRole('button', { name: 'Save' }).click();
    await expect(dialog(p)).toHaveCount(0);
  }

  await go(p, 'Teachers & Payroll');
  for (const [key, name] of [['amina', 'Amina Yusuf'], ['bilal', 'Bilal Omar']]) {
    await p.getByRole('button', { name: 'Add teacher' }).first().click();
    await dialog(p).getByLabel(/^Full name/).fill(name);
    await dialog(p).getByLabel(/^Father's name/).fill('Father');
    await dialog(p).getByLabel(/^National ID/).fill(`NID-${key}`);
    await dialog(p).getByLabel(/^Base salary/).fill('8000');
    await dialog(p).getByRole('button', { name: 'Add teacher' }).click();
    await keepCredentials(p, key);
  }

  await go(p, 'Courses');
  for (const [subject, cls, teacher] of [['Tajweed', 'Grade 3', 'Amina Yusuf'], ['Fiqh', 'Grade 4', 'Bilal Omar']]) {
    await p.getByRole('button', { name: 'Add course' }).first().click();
    await dialog(p).getByLabel(/^Subject/).fill(subject);
    const select = dialog(p).getByLabel(/^Class/);
    await select.selectOption(await select.locator('option', { hasText: cls }).getAttribute('value'));
    await dialog(p).getByLabel(/^Teacher/).selectOption({ label: teacher });
    await dialog(p).getByRole('button', { name: 'Save course' }).click();
    await expect(dialog(p)).toHaveCount(0);
    await expect(p.getByText(subject, { exact: true }).first()).toBeVisible();
  }
});

test('a failed registration never claims success, and nothing is saved', async () => {
  const p = pages.admin;
  await go(p, 'Students & Guardians');
  await p.route('**/api/portal/students', (r) => (r.request().method() === 'POST' ? r.abort() : r.continue()));
  await registerStudent(p, 'Lost Student', '');
  await expect(dialog(p).getByRole('alert')).toBeVisible();
  await expect(p.getByTestId('new-password')).toHaveCount(0);
  await p.unroute('**/api/portal/students');
  await p.reload();
  await expect(p.getByRole('button', { name: 'Register student' }).first()).toBeVisible();
  await expect(p.getByText('Lost Student')).toHaveCount(0);
});

test('registered student is saved and appears only for the right teacher', async ({ browser }) => {
  const p = pages.admin;
  await registerStudent(p, 'Zayd Ali', 'Amina Yusuf');
  await keepCredentials(p, 'zayd');
  await p.reload();
  await expect(row(p, 'Zayd Ali')).toContainText('Amina Yusuf');

  const amina = await firstSignIn(browser, 'amina');
  await go(amina, 'My Students');
  await expect(row(amina, 'Zayd Ali')).toContainText('Grade 3');
  await expect(row(amina, 'Zayd Ali')).toContainText('Guardian of Zayd Ali');
  const bilal = await firstSignIn(browser, 'bilal');
  await go(bilal, 'My Students');
  await expect(bilal.getByText('No students are assigned to you yet')).toBeVisible();
  await expect(bilal.getByText('Zayd Ali')).toHaveCount(0);
});

test('signing in still opens the portal when the site was updated while the tab was open', async ({ browser }) => {
  // Not newPage(): the missing files cause errors here on purpose.
  const page = await (await browser.newContext()).newPage();
  let updated = true;
  // The old portal files are gone: the server answers with the website page instead, as Vercel does.
  await page.route(/assets\/(MainLayout|\w+Dashboard)-/, (r) => (updated ? r.fulfill({ contentType: 'text/html', body: '<!doctype html>' }) : r.continue()));
  await page.goto('/portal');
  await fillLogin(page, accounts.amina.username, accounts.amina.password);
  await page.waitForEvent('framenavigated', { predicate: () => page.url().endsWith('/portal/teacher') });
  updated = false; // reloading fetches the current version
  await expect(page.getByRole('heading', { name: 'Welcome, Amina Yusuf' })).toBeVisible();

  // If the files can't be had at all, the person gets a message instead of an empty green page.
  updated = true;
  await page.reload();
  await expect(page.getByRole('button', { name: 'Reload page' })).toBeVisible();
  updated = false;
  await page.getByRole('button', { name: 'Reload page' }).click();
  await expect(page.getByRole('heading', { name: 'Welcome, Amina Yusuf' })).toBeVisible();
  await page.context().close();
});

test('teacher saves attendance and grades; both survive refresh and reach the student', async ({ browser }) => {
  const a = pages.amina;
  await go(a, 'Attendance');
  await a.getByRole('button', { name: 'Mark the rest present' }).click();
  await a.getByRole('button', { name: 'Save attendance' }).click();
  await expect(a.getByText('Saved', { exact: true }).first()).toBeVisible();
  await a.reload();
  await expect(a.getByText('1 present')).toBeVisible();

  await go(a, 'Gradebook');
  const marks = a.getByRole('spinbutton');
  await expect(marks).toHaveCount(4);
  const max = await marks.evaluateAll((all) => all.map((x) => (x as HTMLInputElement).max));
  for (let i = 0; i < 4; i++) await marks.nth(i).fill(String(Number(max[i]) - 1));
  await a.getByRole('button', { name: 'Save grades' }).click();
  await expect(a.getByText('All changes saved')).toBeVisible();
  await a.reload();
  await expect(a.getByRole('spinbutton').first()).toHaveValue(String(Number(max[0]) - 1));

  const z = await firstSignIn(browser, 'zayd');
  await expect(z.getByRole('main').getByText('Amina Yusuf').first()).toBeVisible();
  await go(z, 'My Grades');
  await expect(z.getByRole('main').getByText('96 / 100')).toBeVisible();
  await go(z, 'My Attendance');
  await expect(row(z, 'Tajweed')).toContainText('Present');
});

test('payment is saved with a receipt the student can see', async () => {
  const p = pages.admin;
  await p.getByRole('button', { name: 'Record payment for Zayd Ali' }).click();
  await dialog(p).getByLabel(/^Amount/).fill('500');
  await dialog(p).getByRole('button', { name: 'Save payment' }).click();
  await expect(row(p, 'Zayd Ali')).toContainText('1,000');
  const z = pages.zayd;
  await z.reload();
  await go(z, 'My Fees');
  await expect(z.getByRole('row')).toHaveCount(2);
  await expect(z.getByRole('row').nth(1)).toContainText('500');
});

test('announcement reaches the audience that was chosen', async () => {
  const p = pages.admin;
  await go(p, 'Announcements');
  await p.getByRole('button', { name: 'New announcement' }).first().click();
  await dialog(p).getByLabel(/^Title/).fill('Staff meeting');
  await dialog(p).getByLabel(/^Message/).fill('Thursday after Asr.');
  const audience = dialog(p).getByLabel(/^Who sees it/);
  await audience.selectOption(await audience.locator('option', { hasText: /teachers/i }).first().getAttribute('value'));
  await dialog(p).getByRole('button', { name: 'Publish' }).click();
  await expect(p.getByText('Staff meeting').first()).toBeVisible();
  await pages.amina.goto('/');
  await pages.amina.goto('/portal');
  await expect(pages.amina.getByText('Staff meeting')).toBeVisible();
  await pages.zayd.goto('/portal');
  await expect(pages.zayd.getByRole('heading', { name: 'Welcome, Zayd Ali' })).toBeVisible();
  await expect(pages.zayd.getByText('Staff meeting')).toHaveCount(0);
});

test('moving the student to another class and teacher updates everyone', async () => {
  const p = pages.admin;
  await go(p, 'Students & Guardians');
  await p.getByRole('button', { name: 'Edit Zayd Ali' }).click();
  const cls = dialog(p).getByLabel(/^Class \(/);
  await cls.selectOption(await cls.locator('option', { hasText: 'Grade 4' }).getAttribute('value'));
  await dialog(p).getByLabel(/^Personal teacher/).selectOption({ label: 'Bilal Omar' });
  await dialog(p).getByRole('button', { name: 'Save changes' }).click();
  await expect(row(p, 'Zayd Ali')).toContainText('Bilal Omar');
  await pages.bilal.reload();
  await expect(row(pages.bilal, 'Zayd Ali')).toContainText('Grade 4');
  await go(pages.amina, 'My Students');
  await pages.amina.reload();
  await expect(pages.amina.getByText('No students are assigned to you yet')).toBeVisible();
  await pages.zayd.reload();
  await expect(pages.zayd.getByRole('main').getByText('Bilal Omar').first()).toBeVisible();
});

test('a teacher or student cannot open office screens or use office requests', async () => {
  for (const name of ['amina', 'zayd']) {
    await pages[name].goto('/portal/admin/students');
    await expect(pages[name].getByRole('heading', { name: /^Welcome,/ })).toBeVisible();
    const status = await pages[name].evaluate(async () => (await fetch('/api/portal/teachers', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'portal' }, body: '{}' })).status);
    expect(status).toBe(403);
  }
});

test('archiving removes the student everywhere and restoring brings them back', async () => {
  const p = pages.admin;
  await p.getByRole('button', { name: 'Archive Zayd Ali' }).click();
  await dialog(p).getByRole('button', { name: /archive/i }).last().click();
  await expect(p.getByText('Zayd Ali')).toHaveCount(0);
  await pages.zayd.reload();
  await expect(pages.zayd.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
  await pages.bilal.reload();
  await expect(pages.bilal.getByText('Zayd Ali')).toHaveCount(0);
  await p.getByRole('button', { name: 'Show archived' }).click();
  await row(p, 'Zayd Ali').getByRole('button', { name: /restore/i }).click();
  await p.reload();
  await expect(row(p, 'Zayd Ali')).toContainText('Bilal Omar');
});

test("one student's whole file can be downloaded or printed on any day, by the office only", async () => {
  const p = pages.admin;
  await p.getByRole('button', { name: 'View Zayd Ali' }).click();
  const download = p.waitForEvent('download');
  await dialog(p).getByRole('button', { name: 'Download Excel' }).click();
  expect((await download).suggestedFilename()).toMatch(/^STU_\d+_Zayd_Ali_.*\.xlsx$/);
  await p.evaluate(() => {
    // Keep the page that would be printed, without opening the print window.
    const add = document.body.append.bind(document.body);
    document.body.append = (...nodes) => { add(...nodes); (nodes[0] as HTMLIFrameElement).contentWindow!.print = () => {}; };
  });
  await dialog(p).getByRole('button', { name: 'Print or save as PDF' }).click();
  const printed = p.frameLocator('iframe').locator('body');
  await expect(printed).toContainText('Student file: Zayd Ali');
  await expect(printed).toContainText('Semester 1, 2026/2027, Grade 4 - B');
  await expect(printed).toContainText(/RCP-/);
  await dialog(p).getByRole('button', { name: 'Close' }).last().click();
  await pages.bilal.reload();
  await go(pages.bilal, 'My Students');
  await pages.bilal.getByRole('button', { name: 'View Zayd Ali' }).first().click();
  await expect(dialog(pages.bilal).getByText('Student ID')).toBeVisible();
  await expect(dialog(pages.bilal).getByRole('button', { name: 'Download Excel' })).toHaveCount(0);
  await dialog(pages.bilal).getByRole('button', { name: 'Close' }).last().click();
});

test('closing the term carries students forward', async () => {
  const p = pages.admin;
  await go(p, 'Term Closure');
  const next = p.getByLabel(/^Continue in/);
  await next.selectOption(await next.locator('option', { hasText: 'Semester 2' }).getAttribute('value'));
  await p.getByLabel(/^Type "Semester 1"/).fill('Semester 1');
  await p.getByRole('button', { name: 'Close Semester 1' }).click();
  await expect(p.locator('header').getByText('Semester 2')).toBeVisible();
  await go(p, 'Students & Guardians');
  await expect(row(p, 'Zayd Ali')).toContainText('Grade 4');
});

test('the closed term can be read as a whole and downloaded', async () => {
  const p = pages.admin;
  await go(p, 'Closed Terms');
  await expect(p.getByText(/^Closed on /)).toBeVisible();
  await expect(row(p, 'Zayd Ali')).toContainText('Grade 4');
  await p.getByLabel('Class', { exact: true }).selectOption({ label: 'Grade 4 - B' });
  const download = p.waitForEvent('download');
  await p.getByRole('button', { name: 'Download Excel for Grade 4 - B' }).click();
  expect((await download).suggestedFilename()).toMatch(/^Semester_1_2026_2027_Grade_4_B_.*\.xlsx$/);
});

test('a new school year: the class moves up in one step, and nobody registers again', async () => {
  const p = pages.admin;
  await go(p, 'Academic Setup');
  await p.getByRole('button', { name: 'Add year' }).click();
  await dialog(p).getByLabel(/^Name/).fill('2027/2028');
  await dialog(p).getByLabel(/^Starts/).fill('2027-09-01');
  await dialog(p).getByLabel(/^Ends/).fill('2028-08-31');
  await dialog(p).getByRole('button', { name: 'Save' }).click();
  await expect(dialog(p)).toHaveCount(0);
  await p.getByRole('button', { name: 'Add term' }).first().click();
  await dialog(p).getByLabel(/^Name/).fill('First term');
  await dialog(p).getByLabel(/^Starts/).fill('2027-09-01');
  await dialog(p).getByLabel(/^Ends/).fill('2028-01-31');
  await dialog(p).getByRole('button', { name: 'Save' }).click();
  await expect(dialog(p)).toHaveCount(0);
  await go(p, 'Term Closure');
  await p.getByLabel(/^Continue in/).selectOption({ label: 'First term, 2027/2028' });
  await p.getByLabel(/^Type "Semester 2"/).fill('Semester 2');
  await p.getByRole('button', { name: 'Close Semester 2' }).click();
  await expect(p.getByRole('button', { name: 'Move classes up' })).toBeVisible();

  await go(p, 'Academic Setup');
  await p.getByRole('button', { name: 'Add class' }).click();
  await dialog(p).getByLabel(/^Grade or level/).fill('Grade 5');
  await dialog(p).getByLabel(/^Section/).fill('B');
  await dialog(p).getByRole('button', { name: 'Save' }).click();
  await expect(dialog(p)).toHaveCount(0);
  await p.getByRole('button', { name: 'Move classes up' }).click();
  const from = dialog(p).getByLabel(/^Grade 4 - B \(1 student\)/);
  await expect(from.locator('option:checked')).toHaveText('Grade 5 - B');
  await dialog(p).getByRole('button', { name: 'Choose students' }).click();
  await dialog(p).getByLabel(/Zayd Ali/).uncheck();
  await expect(dialog(p).getByRole('button', { name: 'Choose a class to move' })).toBeDisabled();
  await dialog(p).getByLabel(/Zayd Ali/).check();
  await dialog(p).getByRole('button', { name: 'Check the move of 1 student' }).click();
  await expect(dialog(p).getByRole('list', { name: 'Moves' })).toContainText('Grade 4 - B to Grade 5 - B: 1 student');
  await dialog(p).getByRole('button', { name: 'Move 1 student' }).click();
  await expect(dialog(p).getByRole('status')).toContainText('1 student moved');
  await dialog(p).getByRole('button', { name: 'Done' }).click();

  // Opening it again must not suggest a second move for someone who has already moved up.
  await p.getByRole('button', { name: 'Move classes up' }).click();
  await expect(dialog(p).getByRole('button', { name: 'Choose a class to move' })).toBeDisabled();
  await dialog(p).getByRole('button', { name: 'Close' }).click();
  await go(p, 'Students & Guardians');
  await expect(row(p, 'Zayd Ali')).toContainText('Grade 5');
  // The same username and password still work, and the student sees the new class.
  await fillLogin(pages.zayd, accounts.zayd.username, accounts.zayd.password);
  await expect(pages.zayd.getByRole('main').getByText('Grade 5').first()).toBeVisible();
});

test('signing out ends the session, and the records are still there afterwards', async ({ browser }) => {
  const p = pages.admin;
  await p.getByRole('button', { name: 'Logout' }).click();
  await p.goto('/portal/admin/students');
  await expect(p.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
  const again = await newPage(browser, 'admin');
  await again.goto('/portal');
  await fillLogin(again, 'admin', PASSWORD);
  await go(again, 'Students & Guardians');
  await expect(row(again, 'Zayd Ali')).toBeVisible();
});

test('public pages open, and nothing raised an error along the way', async ({ browser }) => {
  const page = await newPage(browser, 'public');
  for (const path of ['/', '/about', '/programs', '/contact', '/faq']) {
    await page.goto(path);
    await expect(page.getByRole('heading').first()).toBeVisible();
  }
  expect(problems).toEqual([]);
});
