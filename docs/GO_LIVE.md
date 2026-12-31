# Going live on Vercel

The website can be deployed without a database, but nobody can sign in to the portal until these steps are done.

1. **Find the right project.** In [Vercel](https://vercel.com/dashboard), open the project whose Domains list shows the address people use. Do the steps in that project only.
2. **Create the database.** Add [Neon](https://vercel.com/marketplace/neon) (PostgreSQL) from the Vercel Marketplace, and connect it to this project. Leave the name prefix empty and keep password sign-in. Select **Production** only, and untick Preview, so that test versions of the site can never change real records. This adds `DATABASE_URL` and `DATABASE_URL_UNPOOLED` by itself. With another PostgreSQL provider, add `DATABASE_URL` yourself.
3. **Choose the first administrator's password.** Under **Settings, Environment Variables**, add `ADMIN_INITIAL_PASSWORD` for Production, with a password of at least 8 characters. The username is `admin`, unless you also add `ADMIN_USERNAME`.
4. **Deploy.** Merge to `main`, or press **Redeploy**. The build creates the tables and the first administrator.
5. **Check.** `https://YOUR-ADDRESS/api/health` should answer `{"status":"ok","database":"connected"}`.
6. **Sign in** at `/portal` as `admin`. You are asked for a new password. Then delete `ADMIN_INITIAL_PASSWORD` from Vercel. If the password is refused, correct `ADMIN_INITIAL_PASSWORD` and redeploy: until the first sign-in, each deploy sets the password to that value.
7. **Set up the school, in this order:** Academic Setup (year, term, classes), Teachers, Courses, Students. Each new teacher or student gets a username and temporary password, shown once.

If the build stops with a database error, the version that was live stays live.

If the only administrator loses their password, run this in `server/` with `DATABASE_URL` set: `npm run admin:reset -- admin`

## Telegram (optional)

1. Create a bot with [@BotFather](https://t.me/BotFather). Add its token to Vercel as `TELEGRAM_BOT_TOKEN`.
2. Add `TELEGRAM_WEBHOOK_SECRET`: a long random text of letters and digits. Redeploy.
3. Connect the bot once, from a terminal:

   ```bash
   curl "https://api.telegram.org/bot$TELEGRAM_BOT_TOKEN/setWebhook" \
     -d "url=https://YOUR-ADDRESS/api/telegram/webhook" -d "secret_token=$TELEGRAM_WEBHOOK_SECRET"
   ```
4. Open the portal's Telegram page. It checks the token with Telegram and says whether the bot works.
5. Registering a teacher or student shows a Telegram link and QR code under the sign-in details. The teacher, or the student's guardian, opens it and presses Start. It works once, for 7 days; make a new one on the Telegram page. For a guardian who is not there, press Copy message and send it to them: it has the steps and their link, in Amharic and English together, or in one language, Arabic included.

## Starting a new school year

1. **Academic Setup:** add the new year and its first term.
2. **Term Closure:** close the old term and choose the new one under "Continue in". Students, classes and courses carry over.
3. **Academic Setup > Move classes up:** check where each class goes, untick students who repeat the year, and confirm. Nobody is registered again.

To move the highest class too, first add a class for it, such as "Graduates 2027".

## Backups

Check the backup or restore window your database plan includes, and make a copy before big changes such as closing a term.
