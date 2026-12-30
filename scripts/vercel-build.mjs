// Builds the website and the API for Vercel. A production build also brings the
// database up to date before the new version goes live, so a failed migration
// stops the deployment and the previous version keeps running.
import { execSync } from 'node:child_process';

const run = (command, env = {}) => {
  console.log(`> ${command}`);
  execSync(command, { stdio: 'inherit', env: { ...process.env, ...env } });
};

run('npm run build');
run('npm --prefix server run build');

const { VERCEL_ENV, DATABASE_URL, DATABASE_URL_UNPOOLED } = process.env;
if (!DATABASE_URL) {
  console.warn('DATABASE_URL is not set. The public website will work, but the portal cannot open until a database is connected.');
} else if (!VERCEL_ENV) {
  throw new Error('VERCEL_ENV is missing. In the Vercel project, turn on "Automatically expose System Environment Variables" under Settings, Environment Variables.');
} else if (VERCEL_ENV === 'production') {
  // Migrations need a direct connection. Neon provides one as DATABASE_URL_UNPOOLED.
  const direct = { DATABASE_URL: DATABASE_URL_UNPOOLED || DATABASE_URL };
  run('npm --prefix server run db:migrate', direct);
  run('npm --prefix server run db:seed', direct);
}
