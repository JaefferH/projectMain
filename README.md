# Al Imam Hassan Mosque & Madrasah — Management System
> **مَسْجِدُ وَمَدْرَسَةُ الإِمَامِ حَسَنٍ** • **አል ኢማም ሀሰን መስጂድ እና መድረሳ**

A comprehensive, multi-lingual Academic & Administrative Management Portal built for **Al Imam Hassan Mosque & Madrasah**, supporting student enrollments, faculty profiles, attendance registers, gradebooks, finance ledgers, and automated semester closure workflows.

---

## Key Features

### 1. Multi-Lingual & RTL Support
* **Languages Supported**: English, አማርኛ (Amharic), and العربية (Arabic).
* Dynamic RTL direction switching for Arabic typography and right-to-left layout alignment.
* Interactive Flag Dropdown selector available on public pages and portal dashboards.

### 2. Day & Night Mode System
* Global light and dark mode styling with high-contrast emerald (`#047857` / `#042c22`) and glowing mint (`#34d399` / `#6ee7b7`) palettes.
* The portal itself is always dark.

### 3. Administrator Portal (`/portal` -> Admin)
* **Student Enrollments & Guardians**: Manage student records, tuition fee status, and parent contact information.
* **Faculty & Employee Profiles**: Manage teacher details, base salary, national IDs, and assigned classes.
* **Academic Setup**: Academic years, terms, classes and sections. In a new year, *Move classes up* moves every class to the next grade in one step.
* **Attendance, Grades & Announcements**: For every course, and for chosen audiences.
* **Teacher Attendance Audit**: Log and track daily teacher attendance with database persistence.
* **Institute Finance & Ledger**: Audit income/expenses, generate financial statements, and track tuition payments.
* **Academic Courses & Classes**: Create, edit, and assign classrooms, schedules, and faculty.
* **Telegram Communication Gateway**: Broadcast announcements and updates via Telegram integration.
* **Academic Term Closure Wizard**: Freeze term marks, attendance, and fee logs into permanent timelines before resetting active workspaces.

### 4. Teacher Portal (`/portal` -> Teacher)
* **Class Roster & Student Details**: Access assigned student lists and guardian contacts.
* **Student Attendance Register**: Mark daily student attendance (`Present`, `Absent`, `Permission`).
* **Assessments & Gradebook**: Record test scores, midterm marks, and final exam grades.
* **Teaching Schedule & Timetable**: View weekly class schedules and classroom locations.
* **Personal Salary Ledger**: Inspect monthly salary statements, payment methods, and payslips.

### 5. Student Portal (`/portal` -> Student)
* **Academic Assessment Report**: View course grades, averages, and results of earlier terms.
* **Attendance Audit**: Track personal attendance percentage and monthly breakdown.
* **Class Timetable**: View daily class schedules and assigned teachers.
* **Tuition Fee Ledger**: Check fee status, payments made, and outstanding balances.

---

## Tech Stack

* **Frontend**: React 18, Vite 8, TypeScript, Tailwind CSS, Framer Motion, Lucide React Icons.
* **Backend**: Node.js, Express.js, TypeScript, Prisma ORM.
* **Database & Caching**: PostgreSQL through Prisma. Redis is optional.
* **Exporting**: SheetJS (`xlsx`) for dataset exports to Excel.

---

## Running it

You need Node.js 22 and a PostgreSQL database.

```bash
npm run install:all
cp server/.env.example server/.env   # set DATABASE_URL and ADMIN_INITIAL_PASSWORD
npm --prefix server run db:migrate
npm --prefix server run db:seed      # first administrator only, no sample records
npm run dev                          # website on 5173, API on 5000
```

* [Going live on Vercel](docs/GO_LIVE.md)
* [How the system works](docs/HOW_IT_WORKS.md)

## Tests

```bash
TEST_DATABASE_URL=postgresql://... npm --prefix server test   # creates and removes its own databases
E2E_DATABASE_URL=postgresql://... npm run test:e2e            # needs an empty, throwaway database
```
