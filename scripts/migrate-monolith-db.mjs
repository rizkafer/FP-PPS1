import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const root = process.cwd();
const sourcePath = process.env.UC01_DB_PATH || path.join(root, "data", "uc01.sqlite");
if (!existsSync(sourcePath)) {
  console.log("Legacy database not found; microservices will initialize their own seed data.");
  process.exit(0);
}

function openTarget(envKey, filename) {
  const filePath = process.env[envKey] || path.join(process.env.DATA_DIR || path.join(root, "data"), filename);
  mkdirSync(path.dirname(filePath), { recursive: true });
  const db = new DatabaseSync(filePath);
  db.exec("PRAGMA journal_mode = WAL;");
  return db;
}

const source = new DatabaseSync(sourcePath, { readOnly: true });
const campaigns = openTarget("CAMPAIGN_DB_PATH", "campaign-service.sqlite");
const tasks = openTarget("CONTENT_TASK_DB_PATH", "content-task-service.sqlite");
campaigns.exec("CREATE TABLE IF NOT EXISTS campaigns (campaign_id TEXT PRIMARY KEY, campaign_name TEXT NOT NULL, status TEXT NOT NULL CHECK (status = 'ACTIVE'));");
tasks.exec(`CREATE TABLE IF NOT EXISTS content_tasks (
  task_id TEXT PRIMARY KEY, title TEXT NOT NULL, creator_id TEXT NOT NULL, campaign_id TEXT NOT NULL,
  campaign_name TEXT NOT NULL, deadline TEXT NOT NULL, status TEXT NOT NULL CHECK (status = 'To Do'), created_at TEXT NOT NULL
);`);

const campaignRows = source.prepare("SELECT campaign_id, campaign_name, status FROM campaigns").all();
const insertCampaign = campaigns.prepare("INSERT OR IGNORE INTO campaigns (campaign_id, campaign_name, status) VALUES (?, ?, ?)");
for (const row of campaignRows) insertCampaign.run(row.campaign_id, row.campaign_name, row.status);

const taskRows = source.prepare(`SELECT t.task_id, t.title, t.creator_id, t.campaign_id, c.campaign_name, t.deadline, t.status, t.created_at
  FROM content_tasks t JOIN campaigns c ON c.campaign_id = t.campaign_id`).all();
const insertTask = tasks.prepare(`INSERT OR IGNORE INTO content_tasks
  (task_id, title, creator_id, campaign_id, campaign_name, deadline, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
let copied = 0;
for (const row of taskRows) {
  const result = insertTask.run(row.task_id, row.title, row.creator_id, row.campaign_id, row.campaign_name, row.deadline, row.status, row.created_at);
  if (result.changes > 0) copied += 1;
}

source.close();
campaigns.close();
tasks.close();
console.log(`Migrated ${campaignRows.length} campaign rows and ${copied} task rows. Legacy database preserved at ${sourcePath}.`);
