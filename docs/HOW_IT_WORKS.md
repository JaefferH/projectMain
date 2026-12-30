# How the system works

```
Browser (React)  ──/api──▶  Express API  ──Prisma──▶  PostgreSQL
```

On Vercel, `api/index.js` runs the Express app from `server/` as one function, next to the static website.

- **The database is the only place records live.** The browser keeps nothing except the language and theme.
- **A success message appears only after the server answers that the save worked.** Saves that touch several tables run in one transaction, so they are saved completely or not at all.
- **The server decides what each person sees.** `GET /api/portal/data` returns only the records that person may see, and every other request checks the role and the assignment again.

## Who sees a student

| Person | Sees |
| --- | --- |
| Administrator | Every student |
| Teacher | Students in the classes of their courses, in their homeroom class, or assigned to them as personal teacher |
| Student | Only their own record |

A teacher can record attendance and grades only for courses they teach. Moving a student or changing a course's teacher takes effect on the next request, for everyone.

## Where things are

| Path | What |
| --- | --- |
| `server/src/portal/` | The API the portal uses |
| `server/src/modules/` | The older management API, limited to administrators and to reading |
| `server/prisma/` | Database schema, migrations and first-time setup |
| `src/pages/`, `src/routes/` | Portal screens, public website |
| `src/store/` | Who is signed in and on which screen; the records loaded from the server |
| `server/tests/`, `e2e/` | API tests, browser tests |
