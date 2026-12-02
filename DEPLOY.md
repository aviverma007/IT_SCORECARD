# Hosting the IT Scorecard on a company server

The app is one Node process: it serves the screens **and** the API on one port (default 4000).

## 1. On the server (Windows Server or Linux)

Install **Node.js 22 LTS** (https://nodejs.org) and **Git**, then:

```bash
git clone https://github.com/aviverma007/IT_SCORECARD.git
cd IT_SCORECARD
npm run setup
copy backend\.env.example backend\.env        # Linux: cp backend/.env.example backend/.env
```

Edit `backend\.env`: SQL_* (required), PORT, API_KEY, and later ZOHO_* / ZALR_* / SNIPEIT_*.

```bash
npm run db:init        # creates the IT_SCORECARD database and tables
npm run build          # builds frontend/dist/index.html
npm start              # test: open http://SERVER-IP:4000
```

## 2. Keep it running (PM2)

```bash
npm i -g pm2
pm2 start ecosystem.config.cjs
pm2 save
# Windows auto-start after reboot:
npm i -g pm2-windows-startup && pm2-startup install
# Linux auto-start:  pm2 startup  (run the command it prints)
```

`pm2 logs it-scorecard` shows logs; `pm2 restart it-scorecard` after changes.

## 3. Open the port

Windows (run PowerShell as admin):

```powershell
New-NetFirewallRule -DisplayName "IT Scorecard" -Direction Inbound -Protocol TCP -LocalPort 4000 -Action Allow
```

Users then open `http://SERVER-IP:4000`.

## 4. (Optional) Nice URL with IIS

To serve it as `http://itscorecard` / `https://itscorecard.<company domain>` on port 80/443:
1. Install IIS **URL Rewrite** and **Application Request Routing (ARR)**; in ARR "Server Proxy Settings" tick *Enable proxy*.
2. Create a site bound to the host name, and add this `web.config` in its folder:

```xml
<configuration>
  <system.webServer>
    <rewrite>
      <rules>
        <rule name="scorecard" stopProcessing="true">
          <match url="(.*)" />
          <action type="Rewrite" url="http://localhost:4000/{R:1}" />
        </rule>
      </rules>
    </rewrite>
  </system.webServer>
</configuration>
```

3. Ask for a DNS A-record `itscorecard` → server IP.

## 5. Updating

```bash
git pull
npm run setup
npm run build
pm2 restart it-scorecard
```

## Troubleshooting

| Symptom | Fix |
|---|---|
| `Node … is too old` | Install Node 22 LTS, reopen the terminal |
| `Cannot find module @rollup/...win32` or `@tailwindcss/oxide-win32...` | Delete `frontend\node_modules` and `frontend\package-lock.json`, run `npm run setup` again |
| Sidebar says "Preview: sample data" | API can't reach SQL Server: check `http://SERVER-IP:4000/api/health` and `backend\.env` |
| `ELOGIN` / `ESOCKET` in logs | Wrong SQL login, or SQL Server not listening on TCP 1433 (SQL Server Configuration Manager → TCP/IP → Enabled) |
| Page blank on another PC | Use `http://SERVER-IP:4000`, not `localhost`; check the firewall rule |
