# IT_SCORECARD

IT team scorecard for Smart World Developers: ten tabs, each with KPI tiles, filters and drill-downs,
plus an **Edit** mode on every page (add / edit / delete records, Excel import & export, API sync).

| Tab | What it shows | Data source |
|---|---|---|
| SLA %age | Ticket SLA compliance, overdue, resolution & first-response time, by technician / period / priority / category; Closed · Overdue · Open toggle | Zoho Desk API (+ Excel export) |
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

## Run locally

```bash
# 1. database (once)
cd backend && cp .env.example .env   # fill SQL_* (and Zoho / ZALR / Snipe-IT when ready)
npm install && npm run db:init

# 2. API
npm run dev                           # http://localhost:4000

# 3. frontend
cd ../frontend && npm install && npm run dev   # http://localhost:5173 (proxies /api to :4000)
```

Without the API (or with the DB down) the frontend still runs on built-in sample data and saves edits in the browser.
The sidebar shows which mode you're in.

## Production (single port, IIS / PM2 friendly)

```bash
cd frontend && npm run build          # creates frontend/dist
cd ../backend && npm start            # serves the API and frontend/dist on PORT
```

## Connecting the data

- **Zoho Desk**: create a Self Client at api-console.zoho.in, scope `Desk.tickets.READ,Desk.basic.READ`, generate a refresh token, set `ZOHO_*`. Syncs every 15 minutes (`ZOHO_CRON`). Manual tickets are kept.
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
