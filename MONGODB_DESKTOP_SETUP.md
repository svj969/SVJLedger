# Jayam & SVJ Dashboard — Desktop Software & Offline MongoDB Walkthrough

This project is pre-configured to run **100% offline** as installable **system software** (Desktop App / PWA) AND sync automatically with your local **MongoDB** database.

---

## 1. Install MongoDB Locally (Works 100% Offline)

1. Download **MongoDB Community Server** (free) from [mongodb.com/try/download/community](https://www.mongodb.com/try/download/community).
2. During installation on Windows:
   - Choose **Complete**.
   - Check **"Install MongoDB as a Service"** (runs automatically in the background offline).
   - Check **"Install MongoDB Compass"** (easy visual database viewer).
3. After install, your local MongoDB address is:
   ```
   mongodb://127.0.0.1:27017
   ```
   Database created automatically: **`jayam_svj_db`**  
   Collections: **`workspaces`** (all payroll, EB, canteen, accommodation, admin suppliers, sticky notes, reminders) and **`users`** (salted login accounts).

---

## 2. Start the App + MongoDB Server on Your System

Unzip the downloaded project (`svj-lasertech-project.zip`) and open a terminal inside the folder:

```bash
# 1. Install frontend packages & build the app
npm install
npm run build

# 2. Install & start the local MongoDB backend server
cd server
npm install
npm start
```

Open **`http://127.0.0.1:3000`** in Chrome or Edge.
- You should see `[MongoDB] Connected to mongodb://127.0.0.1:27017/jayam_svj_db` in the terminal.
- Optional: create `server/.env` (see `server/.env.example`) to customize MongoDB and enable **Resend API** email delivery for **Forgot Password** OTP codes:
  ```env
  PORT=3000
  MONGODB_URI=mongodb://127.0.0.1:27017
  MONGODB_DB=jayam_svj_db
  RESEND_API_KEY=your_resend_api_key_here
  RESEND_FROM_EMAIL=HR Ledger <onboarding@resend.dev>
  ```
  *(OTP codes are never shown on screen — they are emailed securely via Resend and stored as expiring hashes in the `password_resets` collection.)*

---

## 3. Install as Standalone Desktop Software (No Browser Bar)

### Option A — 1-Click Desktop App (Recommended, Built-In PWA)
1. While **`http://127.0.0.1:3000`** is open in **Chrome** or **Microsoft Edge**, click the **Install App** button in the top navy bar (or the install icon in the right side of the browser address bar).
2. Click **Install**.
3. Windows adds **Jayam & SVJ** to your **Start Menu / Desktop** — it opens in its own clean software window with its own icon and keeps working offline via the built-in Service Worker!

### Option B — Optional Native Windows `.exe` (Electron)
If you want a standalone `.exe` installer:
```bash
npm install -D electron electron-builder
```
Point Electron's `BrowserWindow` to `http://127.0.0.1:3000` (after launching `server/mongo-server.mjs`).

---

## 4. How Offline Mode & MongoDB Sync Works

- Every edit (salaries, EB uploads, canteen credits, admin contacts, sticky notes, reminders) saves **immediately** to local browser storage (`localStorage`) so the app never loses data even if MongoDB is stopped or internet is off.
- When `server/mongo-server.mjs` is running and MongoDB is connected, the app automatically pushes and pulls changes with **`/api/store`** in the background.
- If the network/internet disconnects, an **Offline Mode** indicator appears in the bottom-left corner and everything stays usable offline.
