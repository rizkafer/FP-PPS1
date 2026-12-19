import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { json, openDatabase, readJson, serviceError } from "../shared/http.js";

type TaskRow = { task_id: string; title: string; creator_id: string; campaign_id: string; campaign_name: string; deadline: string; status: string; created_at: string };
const db = openDatabase("CONTENT_TASK_DB_PATH", "content-task-service.sqlite");
db.exec(`
  CREATE TABLE IF NOT EXISTS content_tasks (
    task_id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    creator_id TEXT NOT NULL,
    campaign_id TEXT NOT NULL,
    campaign_name TEXT NOT NULL,
    deadline TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status = 'To Do'),
    created_at TEXT NOT NULL
  );
`);
const addTask = db.prepare(`
  INSERT OR IGNORE INTO content_tasks
    (task_id, title, creator_id, campaign_id, campaign_name, deadline, status, created_at)
  VALUES (?, ?, ?, ?, ?, ?, 'To Do', ?)
`);
[
  ["TASK-104", "Carousel: hadiah akhir tahun", "CAM-001", "Kampanye Promosi Akhir Tahun", "2026-12-20", "2026-12-16T09:10:00.000Z"],
  ["TASK-103", "Naskah video teaser produk", "CAM-002", "Peluncuran Produk Baru", "2026-12-22", "2026-12-15T14:30:00.000Z"],
  ["TASK-102", "Caption testimoni pelanggan", "CAM-003", "Cerita Pelanggan", "2026-12-24", "2026-12-14T08:00:00.000Z"],
].forEach(([id, title, campaignId, campaignName, deadline, createdAt]) => addTask.run(id, title, "USR-001", campaignId, campaignName, deadline, createdAt));

function mapTask(row: TaskRow) {
  return { taskId: row.task_id, title: row.title, creatorId: row.creator_id, campaignId: row.campaign_id, campaignName: row.campaign_name, deadline: row.deadline, status: "To Do", createdAt: row.created_at };
}

const port = Number(process.env.PORT || 4102);
const server = createServer((request, response) => {
  void (async () => {
    try {
      const url = new URL(request.url || "/", `http://${request.headers.host || "localhost"}`);
      if (request.method === "GET" && url.pathname === "/health") return json(response, 200, { success: true, service: "content-task-service" });
      if (request.method === "GET" && url.pathname === "/internal/tasks") {
        const campaignId = url.searchParams.get("campaignId");
        const query = url.searchParams.get("q")?.trim().toLowerCase();
        const conditions: string[] = [];
        const values: string[] = [];
        if (campaignId) { conditions.push("campaign_id = ?"); values.push(campaignId); }
        if (query) { conditions.push("(LOWER(title) LIKE ? OR LOWER(campaign_name) LIKE ?)"); values.push(`%${query}%`, `%${query}%`); }
        const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
        const rows = db.prepare(`SELECT * FROM content_tasks ${where} ORDER BY created_at DESC`).all(...values) as unknown as TaskRow[];
        const data = rows.map(mapTask);
        return json(response, 200, { success: true, data, pagination: { page: 1, size: data.length, totalItems: data.length } });
      }
      if (request.method === "GET" && url.pathname.startsWith("/internal/tasks/")) {
        const taskId = decodeURIComponent(url.pathname.slice("/internal/tasks/".length));
        const row = db.prepare("SELECT * FROM content_tasks WHERE task_id = ?").get(taskId) as unknown as TaskRow | undefined;
        if (!row) return json(response, 404, { success: false, message: "Tugas tidak ditemukan." });
        return json(response, 200, { success: true, data: mapTask(row) });
      }
      if (request.method === "POST" && url.pathname === "/internal/tasks") {
        const body = await readJson(request) as Record<string, unknown>;
        const { title, campaignId, campaignName, deadline } = body;
        if (typeof title !== "string" || typeof campaignId !== "string" || typeof campaignName !== "string" || typeof deadline !== "string") {
          return json(response, 422, { success: false, message: "Data tugas tidak lengkap." });
        }
        const task = { taskId: `TASK-${randomUUID().slice(0, 8).toUpperCase()}`, title, creatorId: "USR-001", campaignId, campaignName, deadline, status: "To Do", createdAt: new Date().toISOString() };
        addTask.run(task.taskId, task.title, task.creatorId, task.campaignId, task.campaignName, task.deadline, task.createdAt);
        return json(response, 201, { success: true, message: "Tugas berhasil dibuat.", data: task });
      }
      if (request.method === "POST" && url.pathname === "/internal/tasks/migrate") {
        const body = await readJson(request) as { tasks?: unknown };
        if (!Array.isArray(body?.tasks)) return json(response, 400, { success: false, message: "Body harus berisi array tasks." });
        if (body.tasks.length > 500) return json(response, 413, { success: false, message: "Migrasi dibatasi maksimal 500 tugas." });
        const insertLegacy = db.prepare(`INSERT OR IGNORE INTO content_tasks (task_id, title, creator_id, campaign_id, campaign_name, deadline, status, created_at) VALUES (?, ?, 'USR-001', ?, ?, ?, 'To Do', ?)`);
        let imported = 0;
        db.exec("BEGIN IMMEDIATE");
        try {
          for (const value of body.tasks as Array<Record<string, unknown>>) {
            const taskId = typeof value?.id === "string" ? value.id : "";
            const title = typeof value?.title === "string" ? value.title.trim() : "";
            const campaignId = typeof value?.campaignId === "string" ? value.campaignId.trim() : "";
            const deadline = typeof value?.deadline === "string" ? value.deadline : "";
            const createdAt = typeof value?.createdAt === "string" && !Number.isNaN(Date.parse(value.createdAt)) ? value.createdAt : new Date().toISOString();
            const campaignName = typeof value?.campaign === "string" ? value.campaign : "";
            if (!/^TASK-[A-Z0-9-]{3,60}$/i.test(taskId) || !title || !campaignId || !campaignName || !/^\d{4}-\d{2}-\d{2}$/.test(deadline) || Number.isNaN(Date.parse(`${deadline}T00:00:00Z`))) {
              db.exec("ROLLBACK");
              return json(response, 422, { success: false, message: "Tugas lama berisi data yang tidak valid." });
            }
            const result = insertLegacy.run(taskId, title, campaignId, campaignName, deadline, createdAt);
            if (result.changes > 0) imported += 1;
          }
          db.exec("COMMIT");
        } catch (error) {
          db.exec("ROLLBACK");
          throw error;
        }
        return json(response, 200, { success: true, data: { imported, received: body.tasks.length } });
      }
      return json(response, 404, { success: false, message: "Endpoint tugas tidak ditemukan." });
    } catch (error) {
      if (error instanceof SyntaxError) return json(response, 400, { success: false, message: "Body harus berupa JSON yang valid." });
      serviceError(response, "content-task-service", error);
    }
  })();
});

server.listen(port, process.env.HOST || "127.0.0.1", () => console.log(`[content-task-service] listening on :${port}`));
