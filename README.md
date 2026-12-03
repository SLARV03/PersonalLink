# PersonalLink

A private, single-user website for managing bookmarks (folders, tags, notes, search, drag-and-drop) and a cross-device clipboard (text, links, and images). Built with Next.js (App Router), Neon Postgres, Drizzle ORM, and Vercel Blob.

> Visual styling in `src/app/globals.css` is intentionally minimal for now and ready for a custom design pass later.

---

## Deploying to Vercel (one-time setup)

1. Push this folder to a **GitHub** repository.
2. Create a new project in **Vercel** (Hobby plan) and import the repo.
3. Add **Neon Postgres** from the Vercel Marketplace (Storage tab → Connect Store). This sets `DATABASE_URL` automatically.
4. Add a **Vercel Blob** store to the project (Storage tab → Create Database → Blob). This sets `BLOB_READ_WRITE_TOKEN` automatically.
5. In **Project Settings → Environment Variables**, add:
   - `SESSION_SECRET`: a random string of 32+ characters (e.g. run `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`).
   - `ADMIN_SET_PASSWORD`: her initial password (at least 6 characters).
6. Deploy. The build command (`node scripts/migrate.mjs && next build`) automatically creates/migrates the database tables.
7. Send her the `*.vercel.app` link and the initial password.

---

## Admin guide

### How to reset her password
1. In Vercel, go to **Project Settings → Environment Variables**.
2. Change `ADMIN_SET_PASSWORD` to a new password (must be different from its previous value).
3. Trigger a **Redeploy** (Deployments → `...` → Redeploy).
4. On the very next request, the app updates the password and signs out every device. Give her the new password; she can keep it or change it in **Settings** whenever she wants.
5. Leaving `ADMIN_SET_PASSWORD` set afterwards is harmless — it is only re-applied if you change its value again.

### Checking free-tier usage
- **Vercel Blob** (Hobby: 1 GB storage, 10 GB transfer/month, 2,000 uploads/month): check **Observability → Blob** or **Storage → Blob** in Vercel. Images are stored as originals plus small WebP thumbnails so browsing the list uses minimal transfer.
- **Neon Postgres** (Free: 1 GB storage, 100 CU-hours/month): check the Neon dashboard linked from Vercel Storage.

---

## Local development

1. Copy `.env.example` to `.env.local` and adjust `ADMIN_SET_PASSWORD` / `SESSION_SECRET`.
2. Start the bundled local Postgres (PGlite):
   ```bash
   npm run db:local
   ```
3. In another terminal, run migrations and start the dev server:
   ```bash
   npm run db:migrate
   npm run dev
   ```
4. Open `http://localhost:3000`.
   - To test image uploads locally, copy `BLOB_READ_WRITE_TOKEN` from your Vercel Blob store into `.env.local`.

---

## Quick guide for her

- **Signing in:** Enter your password. Keep **"Remember this device"** ticked on your own phone and laptop (stays signed in for 30 days). Untick it on any shared computer so you're signed out as soon as you close the browser.
- **Clipboard:**
  - Paste or type text/links and click **Save clip** (or press `Ctrl+Enter`).
  - Paste an image anywhere on the page (`Ctrl+V`), drag-and-drop an image onto the box, or tap **Add image** on your phone.
  - Up to **100 clips** can be stored at once. Pin important ones to keep them at the top; delete old clips when you reach 100.
  - Switching back to the tab automatically refreshes from your other devices, or tap `↻` in the top right.
- **Bookmarks:**
  - Organize into folders and tags, add notes, and search across everything.
  - Drag the `⋮⋮` handle to reorder bookmarks inside a folder, drag bookmarks onto a folder to move them, or drag folders to reorder them.
- **Settings:**
  - Change your password any time (this also signs out your other devices).
  - Sign out other devices individually or all at once.
  - Download a JSON backup or restore/merge from a previous backup.
