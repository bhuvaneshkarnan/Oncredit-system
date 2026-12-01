# Bold Labs OnCredit — Payment Collection System (MVP v2)

Production-ready implementation of [Payment_Collection_MVP_Spec_v2.pdf](./Payment_Collection_MVP_Spec_v2.pdf) on **Next.js 16 (PWA)**, **PostgreSQL + Prisma 7**, **Better Auth (Email + WhatsApp OTP)**, **Meta Cloud API (Embedded Signup v4 + Coexistence)**, and **Razorpay / UPI**.

---

## Automatic Deploy: GitHub → Vercel (Zero Manual Migration Steps)

Everything needed for automatic database migrations, serverless Prisma generation, PDF fonts, and IST scheduled jobs is included in this repository:

### 1. Push to GitHub
```bash
git add .
git commit -m "Bold Labs OnCredit MVP"
git branch -M main
git remote add origin https://github.com/<your-org>/<your-repo>.git
git push -u origin main
```
*(Note: `.env.local`, `node_modules/`, `.next/`, and `src/generated/prisma/` are excluded automatically by `.gitignore`.)*

### 2. Import into Vercel & Attach PostgreSQL
1. Click **Add New Project** in Vercel and import your GitHub repository.
2. Add **Neon** or **Prisma Postgres** from the Vercel Marketplace (automatically injects `DATABASE_URL`).
3. Add these **Environment Variables** in Vercel Project Settings:
   * `BETTER_AUTH_SECRET` — random 32-byte base64 string
   * `APP_SECRETS_ENCRYPTION_KEY` — random 32-byte base64 string
   * `CRON_SECRET` — random secret protecting `/api/cron/reminders`
   * `NEXT_PUBLIC_META_APP_ID` = `966476346452663`
   * `NEXT_PUBLIC_META_CONFIG_ID` = `2164202260830085`
   * `NEXT_PUBLIC_META_EMBEDDED_SIGNUP_VERSION` = `v4`
   * `NEXT_PUBLIC_META_SESSION_INFO_VERSION` = `3`
   * `META_GRAPH_API_VERSION` = `v21.0`
   * `META_APP_SECRET` — your Meta App Secret (rotate before going live)
   * `META_WEBHOOK_VERIFY_TOKEN` — verify token configured in Meta App Dashboard
   * *(Optional)* `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`
4. Click **Deploy**.
   * `scripts/vercel-build.mjs` automatically runs **`prisma generate` → `prisma migrate deploy` → `next build`** on every deploy.
   * `BETTER_AUTH_URL` and payment links automatically detect your Vercel domain (`VERCEL_PROJECT_PRODUCTION_URL` / `VERCEL_URL`) with no hardcoded URLs needed.

### 3. Automatic IST Scheduled Jobs (`.github/workflows/boldlabs-crons.yml`)
* In your GitHub repo **Settings → Secrets and variables → Actions**, add:
  * `APP_URL` = `https://<your-vercel-domain>`
  * `CRON_SECRET` = same `CRON_SECRET` set in Vercel
* GitHub Actions automatically runs Daily Owner Summary (`08:30 IST`), Monthly Report (`1st at 09:00 IST`), Quiet-Hours Reminder Dispatch (`09:45 IST`), Evening Approval Build (`18:00 IST`), and Promise Evaluation (`19:45 IST`) for free.
* `vercel.json` also configures a native Vercel Cron entry for `/api/cron/reminders?task=dispatch`.

### 4. Meta App Dashboard One-Time Whitelist
1. Add your Vercel domain (`https://<your-vercel-domain>`) under **Facebook Login for Business → Settings → Allowed Domains for the JavaScript SDK**.
2. Point your WhatsApp Webhook Callback URL to `https://<your-vercel-domain>/api/webhooks/meta` and subscribe to `template_category_update`, `messages`, `message_template_status_update`, `account_update`, `phone_number_quality_update`, `smb_message_echoes`, `smb_app_state_sync`, and `history`.

---

## Local Development
```bash
pnpm install
pnpm db:generate
pnpm db:migrate
pnpm dev
```

## Verification
```bash
pnpm test
pnpm typecheck
pnpm build
```
