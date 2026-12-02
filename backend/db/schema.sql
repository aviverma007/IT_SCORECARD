/* IT Scorecard – SQL Server schema.
   Every tab stores its records as JSON documents in one table, so new columns
   from Excel or the APIs never need a migration. Reporting views below expose
   them as normal columns for Power BI / SSRS / ad-hoc SQL. */

IF DB_ID('IT_SCORECARD') IS NULL CREATE DATABASE IT_SCORECARD;
GO
USE IT_SCORECARD;
GO

IF OBJECT_ID('dbo.ScorecardRecords') IS NULL
CREATE TABLE dbo.ScorecardRecords (
  Module     NVARCHAR(64)   NOT NULL,          -- tickets, projects, assets, renewals ...
  Id         NVARCHAR(128)  NOT NULL,
  Data       NVARCHAR(MAX)  NOT NULL CONSTRAINT CK_ScorecardRecords_Json CHECK (ISJSON(Data) = 1),
  Source     NVARCHAR(32)   NOT NULL CONSTRAINT DF_ScorecardRecords_Source DEFAULT ('manual'),  -- manual | excel | zoho | zalr | snipeit
  UpdatedAt  DATETIME2(0)   NOT NULL CONSTRAINT DF_ScorecardRecords_UpdatedAt DEFAULT (SYSDATETIME()),
  UpdatedBy  NVARCHAR(128)  NULL,
  CONSTRAINT PK_ScorecardRecords PRIMARY KEY (Module, Id)
);
GO

IF OBJECT_ID('dbo.ScorecardAudit') IS NULL
CREATE TABLE dbo.ScorecardAudit (
  AuditId    BIGINT IDENTITY(1,1) PRIMARY KEY,
  Module     NVARCHAR(64)  NOT NULL,
  Id         NVARCHAR(128) NOT NULL,
  Action     NVARCHAR(16)  NOT NULL,           -- upsert | delete | bulk
  OldData    NVARCHAR(MAX) NULL,
  NewData    NVARCHAR(MAX) NULL,
  ChangedBy  NVARCHAR(128) NULL,
  ChangedAt  DATETIME2(0)  NOT NULL DEFAULT (SYSDATETIME())
);
GO

IF OBJECT_ID('dbo.SyncLog') IS NULL
CREATE TABLE dbo.SyncLog (
  SyncId     BIGINT IDENTITY(1,1) PRIMARY KEY,
  Source     NVARCHAR(32)  NOT NULL,
  StartedAt  DATETIME2(0)  NOT NULL DEFAULT (SYSDATETIME()),
  FinishedAt DATETIME2(0)  NULL,
  Records    INT           NULL,
  Status     NVARCHAR(16)  NOT NULL DEFAULT ('running'),  -- running | ok | error
  Message    NVARCHAR(MAX) NULL
);
GO

/* ── reporting views ─────────────────────────────────────────────────── */
CREATE OR ALTER VIEW dbo.vw_Tickets AS
SELECT r.Id AS TicketId, j.*
FROM dbo.ScorecardRecords r
CROSS APPLY OPENJSON(r.Data) WITH (
  subject NVARCHAR(400), technician NVARCHAR(128), category NVARCHAR(128), priority NVARCHAR(16), status NVARCHAR(32),
  createdAt DATETIME2 '$.createdAt', dueBy DATETIME2 '$.dueBy', closedAt NVARCHAR(32) '$.closedAt', resolutionHrs DECIMAL(9,1)
) j
WHERE r.Module = 'tickets';
GO

CREATE OR ALTER VIEW dbo.vw_Assets AS
SELECT r.Id, j.*
FROM dbo.ScorecardRecords r
CROSS APPLY OPENJSON(r.Data) WITH (
  assetTag NVARCHAR(64), name NVARCHAR(200), category NVARCHAR(64), status NVARCHAR(32), location NVARCHAR(128),
  assignedTo NVARCHAR(128), cost DECIMAL(14,2), warrantyEnd DATE, amcEnd NVARCHAR(10), insured BIT, insuranceEnd NVARCHAR(10)
) j
WHERE r.Module = 'assets';
GO

CREATE OR ALTER VIEW dbo.vw_RenewalLicences AS
SELECT r.Id AS RenewalId, a.name, a.type, a.vendor, a.important, l.*
FROM dbo.ScorecardRecords r
CROSS APPLY OPENJSON(r.Data) WITH (name NVARCHAR(200), type NVARCHAR(32), vendor NVARCHAR(200), important BIT, licenses NVARCHAR(MAX) AS JSON) a
CROSS APPLY OPENJSON(a.licenses) WITH (plan NVARCHAR(200), seats INT, used INT, cost DECIMAL(14,2), cycle NVARCHAR(32), renewalDate DATE) l
WHERE r.Module = 'renewals';
GO

CREATE OR ALTER VIEW dbo.vw_ProjectKeyPoints AS
SELECT r.Id AS ProjectId, p.name, p.category, p.status, p.owner, p.targetDate, k.text AS keyPoint, k.pct
FROM dbo.ScorecardRecords r
CROSS APPLY OPENJSON(r.Data) WITH (name NVARCHAR(300), category NVARCHAR(32), status NVARCHAR(32), owner NVARCHAR(128), targetDate DATE, keyPoints NVARCHAR(MAX) AS JSON) p
CROSS APPLY OPENJSON(p.keyPoints) WITH (text NVARCHAR(400), pct INT) k
WHERE r.Module = 'projects';
GO
