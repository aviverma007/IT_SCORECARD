# IT_SCORECARD

IT team scorecard for Smart World Developers: ten tabs, each with KPI tiles, filters and drill-downs,
plus an **Edit** mode on every page (add / edit / delete records, Excel import & export, API sync).

| Tab | What it shows | Data source |
|---|---|---|
| SLA %age | SLA compliance (from ServiceDesk Plus due times), overdue, resolution time, open/unassigned, by technician / application / period / priority / category; Closed · Overdue · Open toggle | ServiceDesk Plus, read through IT Manager |
| Project status | INFRA · APPLICATION · SECURITY · OTHERS toggle; % complete per project from its key points | Manual / Excel |
| Application status | Live / UAT / dev / down, uptime, users, issues | Manual (data to be shared) |
| Stakeholders | Meetings per application, requirements raised, % sorted, time to sort, how it was sorted | Manual / Excel |
| Compliance | Controls under headings, status, score, review dates | Manual / Excel (data to be shared) |
| Risk area | Risks under headings, likelihood × impact heat map, mitigation, owners | Manual / Excel |
| IT budget vs usage | Budget, actual, committed (open PO), balance, utilisation, monthly burn; drill to POs / invoices | ZALR report API |
| Vendor management | Order value, delivered, to-be-delivered, Top 10 / #1 vendor, ageing of open POs | ZALR report API |
| Renewals | Applications / Services toggle, missed and upcoming (red / amber), multiple licences per app with own dates, "Renewed" button | Manual / Excel (modelled on Wallos) |
| Asset management | What / where / who, AMC, insurance, warranty, to-return, maintenance log | Snipe-IT API or Excel (modelled on Snipe-IT) |

## Stack

- **frontend/**: React 19 + TypeScript + Vite + Tailwind CSS v4, shadcn project structure (`components.json`, `src/components/ui`, `@/` alias), motion, lucide-react, SheetJS for Excel.
  Design merges the two reference dashboards: Fernly's sidebar, cards, gauge and rising titles, plus Corbel's pastel KPI tiles, segmented pills and slide-out drill-down sheet.
- **backend/**: Node 20 + Express + `mssql`. Every tab is a "collection" stored as JSON rows in `dbo.ScorecardRecords` (with an audit table and reporting views), so new columns from Excel / APIs need no migration.

## Quick start (any laptop)

Needs **Node.js 22 LTS** (or 20.19+) and Git.

```bash
git clone https://github.com/aviverma007/IT_SCORECARD.git
cd IT_SCORECARD
npm run setup        # installs frontend + backend
npm run dev          # API on :4100 + screens on http://localhost:5180
```

It works straight away on sample data (sidebar shows "Preview: sample data").
To save to SQL Server: copy `backend/.env.example` to `backend/.env`, fill `SQL_*`, run `npm run db:init`, restart `npm run dev`; the sidebar turns to "Live: SQL Server".

Every KPI tile is clickable (**View details**) and opens a drill-down; chart bars, donut slices and rows drill down too.

**Ports:** the scorecard uses **4100** (and 5180 while developing), so it runs alongside IT Manager on 4000. To change it, set `PORT=` in `backend/.env`.

## Hosting / open from other devices on the same Wi-Fi

```bash
npm start      # builds the screens if needed, then serves screens + API on port 4100
```

It prints the address for other devices, e.g. `Other devices: http://192.168.1.25:4100`.
Open that on any phone or laptop on the same Wi-Fi / office network.

If other devices can't open it (Windows):
- First run: when Windows Firewall asks about Node.js, tick **Private networks** and Allow.
- Your Wi-Fi must be set to **Private**: Settings → Network & internet → Wi-Fi → (your network) → Private network.
- Or allow the port once (PowerShell as admin):
  `New-NetFirewallRule -DisplayName "IT Scorecard" -Direction Inbound -Protocol TCP -LocalPort 4100 -Action Allow`
- Guest / hotel Wi-Fi often blocks devices from seeing each other; use the office network.

Full server guide (PM2, firewall, IIS URL, updates, troubleshooting): **[DEPLOY.md](DEPLOY.md)**.

## Connecting the data

- **Tickets (ServiceDesk Plus)**: the scorecard reads the tickets IT Manager already syncs, so both apps show the same numbers and app tags.
  1. In IT Manager → Users & rights, create a user (e.g. `scorecard`) with role **Editor** (view-only users can't see untagged tickets).
  2. In `backend/.env`: `IT_MANAGER_URL=http://localhost:4000`, `IT_MANAGER_USER=scorecard`, `IT_MANAGER_PASSWORD=…`.
  3. `npm start`. Tickets refresh every 5 minutes (`TICKETS_SYNC_MINUTES`); the SLA tab has a **Sync now** button. The last copy is cached in `data/` so the tab still works if IT Manager is down.
- **ZALR (SAP)**: set `ZALR_BASE_URL` / credentials, then edit endpoint paths and column names in `backend/src/connectors/zalr.config.js` (one place). Budget amounts entered in the UI are kept if SAP doesn't send them.
- **Assets**: either Snipe-IT (`SNIPEIT_URL`, `SNIPEIT_TOKEN`; AMC / insurance as custom fields named in `connectors/snipeit.js`) or Excel upload from the Assets tab.
- **Existing SQL tables**: map a tab to a table / view in `backend/src/modules.config.js`.
- **Excel**: Edit → *Template* downloads a sheet with the right columns; *Import Excel* matches headers by name (dd/mm/yyyy dates and ₹ amounts are understood).

Manual sync from the command line: `npm run sync:zoho`, `npm run sync:zalr`, `npm run sync:assets`.

## Where to change things

- Sample data / master lists: `frontend/src/data/*` (`common.ts` has technicians, sites, apps)
- SLA hours per priority: `frontend/src/data/tickets.ts` and `SLA_HOURS_*` in backend `.env`
- Tabs and sidebar groups: `frontend/src/modules/registry.ts`
- Theme colours: `frontend/src/index.css` (`--accent` drives every shade)
