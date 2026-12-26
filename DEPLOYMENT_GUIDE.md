# HR Ledger — Full Setup & Deployment Guide

This ZIP contains the complete **HR Ledger** application (Jayam Engineering Branch 1 & SVJ Lasertech Branch 2), including:
- Executive Dashboard, Category Split & Month-Wise Salary Ledger (`Template`, `Import`, `Export CSV`)
- Staff Accommodation, EB Consumption (read-only bills) & Canteen/Expense Segregation
- **Vehicle Tracker** (Company Vehicles + separate **MD Vehicles**, Insurance with policy image upload, PUC, FC, Road Tax, Challans, Driver Details)
- **Admin & Suppliers Master Directory** (Category → Use Case → Supplier drill-down synced with Expenses)
- Inline **`+`** creators beside dropdowns for custom Categories, Use Cases, Organizations & Suppliers
- Sticky Notes, Automated Monthly Reminders, Offline Desktop Software (PWA), and Resend API Email OTP password reset

---

## 1. Quick Start (Local Computer)

### Prerequisites
- **Node.js 20+** (recommended LTS) — https://nodejs.org/
- (Optional) **MongoDB Community Server** or **MongoDB Atlas** free cluster for shared database sync
- (Optional) **Resend API Key** (https://resend.com) for sending Forgot Password OTP emails

### Steps
```bash
# 1. Unzip and enter the folder
cd hr-ledger-project

# 2. Install dependencies
npm install

# 3. Copy environment template and configure secrets
cp .env.example .env

# 4. Run in development mode (port 3000)
npm run dev
```
Open **http://localhost:3000** in Chrome or Edge.

---

## 2. Environment Variables (`.env`)

Never share or commit your `.env` file. Set these values on your server:

```env
# Email OTP for Forgot Password (Resend API)
RESEND_API_KEY=re_your_api_key_here
RESEND_FROM_EMAIL=HR Ledger <noreply@yourdomain.com>

# Optional MongoDB connection (for cloud/multi-PC persistence)
MONGODB_URI=mongodb://127.0.0.1:27017
MONGODB_DB=jayam_svj_db

# Server port
PORT=3000
```

> **Note:** Without `MONGODB_URI`, HR Ledger still works 100% offline using browser `localStorage`. You can back up and restore data anytime from **Import & Rules**.

---

## 3. Install as Desktop Software (Offline PWA)

1. Open HR Ledger in **Google Chrome** or **Microsoft Edge**.
2. Click the **Install App** button in the top navigation bar (or the install icon in the browser address bar).
3. It installs as a standalone desktop window with Start Menu / Desktop shortcut and works offline.

---

## 4. Connect Local / Cloud MongoDB Backend (Optional)

If you want centralized database storage across multiple PCs:
```bash
# Inside the project folder
cd server
cp .env.example .env
# Edit server/.env with your MONGODB_URI and RESEND_API_KEY
npm install
node mongo-server.mjs
```
See `MONGODB_DESKTOP_SETUP.md` inside this project for full MongoDB Compass & Atlas walkthrough.

---

## 5. Production Deployment

### Option A — Deploy on a Node.js Host (Render / Railway / DigitalOcean / VPS)
1. Upload/push this project folder (excluding `node_modules` and `.env`).
2. Set environment variables (`RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `MONGODB_URI`, `NODE_ENV=production`) in the host dashboard.
3. Build command:
   ```bash
   npm install && npm run build
   ```
4. Start command:
   ```bash
   npm run start
   ```
   *(Ensure `"start": "node server.ts"` or run via `npx tsx server.ts` on Node versions below 22.6.)*
5. Serve over **HTTPS** so PWA install and offline caching work properly.

### Option B — Windows Office PC / LAN Server
1. Run `npm install && npm run build`.
2. Start the server with `npx tsx server.ts`.
3. Keep it running automatically with **PM2**:
   ```bash
   npm install -g pm2
   pm2 start "npx tsx server.ts" --name hr-ledger
   pm2 save
   ```
4. Access from any office PC on the same Wi-Fi/LAN at `http://<SERVER-PC-IP>:3000`.

### Option C — Deploy on Vercel (Recommended for `*.vercel.app`)
This project includes ready-to-run Vercel Serverless Functions in `/api/` and `vercel.json` so Login, Sign Up, Forgot Password (Resend OTP), and MongoDB sync all work on Vercel with zero 404 errors.
1. Push/upload the **entire** project folder (make sure `/api/` and `vercel.json` are included).
2. In Vercel Dashboard → **Settings → Environment Variables**, add:
   - `RESEND_API_KEY` — your Resend API key
   - `RESEND_FROM_EMAIL` — your verified sender (e.g. `HR Ledger <noreply@yourdomain.com>`). *(Note: Resend's default `onboarding@resend.dev` can only send to your own Resend account email.)*
   - `MONGODB_URI` — your MongoDB Atlas connection string *(optional, required to share accounts & data across different browsers/devices)*
   - `MONGODB_DB` — `jayam_svj_db` *(optional)*
3. Trigger a **Redeploy** in Vercel after adding or editing Environment Variables so the serverless functions pick them up.

---

## 6. Security Checklist Before Going Live
- Keep `RESEND_API_KEY` and `MONGODB_URI` strictly in server `.env` (never in frontend `VITE_*` vars).
- Verify your sender domain inside Resend so password-reset OTP emails land in the inbox.
- Restrict MongoDB network access and enable authentication on production clusters.
- Use regular CSV/JSON backups from **Import & Rules** for audit archives.
