import { createServer } from "node:http";
import { json, readJson, serviceError } from "../shared/http.js";

const campaignServiceUrl = process.env.CAMPAIGN_SERVICE_URL || "http://127.0.0.1:4101";
const contentTaskServiceUrl = process.env.CONTENT_TASK_SERVICE_URL || "http://127.0.0.1:4102";
const port = Number(process.env.PORT || 4103);

const server = createServer((request, response) => {
  void (async () => {
    try {
      const url = new URL(request.url || "/", `http://${request.headers.host || "localhost"}`);
      if (request.method === "GET" && url.pathname === "/health") return json(response, 200, { success: true, service: "content-task-process-service" });
      if (request.method !== "POST" || url.pathname !== "/api/v1/content-task-processes") {
        return json(response, 404, { success: false, message: "Endpoint proses tugas tidak ditemukan." });
      }

      let body: unknown;
      try {
        body = await readJson(request);
      } catch {
        return json(response, 400, { success: false, message: "Body harus berupa JSON yang valid." });
      }
      if (!body || typeof body !== "object" || Array.isArray(body)) {
        return json(response, 400, { success: false, message: "Body harus berupa objek JSON." });
      }

      const payload = body as Record<string, unknown>;
      const title = typeof payload.title === "string" ? payload.title.trim() : "";
      const campaignId = typeof payload.campaignId === "string" ? payload.campaignId.trim() : "";
      const deadline = typeof payload.deadline === "string" ? payload.deadline.trim() : "";
      const errors: Array<{ field: string; message: string }> = [];
      if (!title) errors.push({ field: "title", message: "Judul Tugas wajib diisi." });
      else if (title.length > 120) errors.push({ field: "title", message: "Judul Tugas maksimal 120 karakter." });
      if (!campaignId) errors.push({ field: "campaignId", message: "Kampanye wajib dipilih." });
      if (!deadline) errors.push({ field: "deadline", message: "Tenggat Waktu wajib diisi." });
      else if (!/^\d{4}-\d{2}-\d{2}$/.test(deadline) || Number.isNaN(Date.parse(`${deadline}T00:00:00Z`))) {
        errors.push({ field: "deadline", message: "Tenggat Waktu harus berformat YYYY-MM-DD." });
      }
      if (errors.length) return json(response, 422, { success: false, message: "Silakan lengkapi semua isian form.", errors });

      let campaignResponse: Response;
      try {
        campaignResponse = await fetch(`${campaignServiceUrl}/internal/campaigns/${encodeURIComponent(campaignId)}`, { signal: AbortSignal.timeout(5000) });
      } catch {
        return json(response, 503, { success: false, message: "Campaign Service sedang tidak tersedia." });
      }
      if (campaignResponse.status === 404) {
        return json(response, 422, { success: false, message: "Kampanye yang dipilih tidak tersedia.", errors: [{ field: "campaignId", message: "Kampanye tidak ditemukan." }] });
      }
      if (!campaignResponse.ok) return json(response, 503, { success: false, message: "Campaign Service gagal memproses permintaan." });

      const campaignPayload = await campaignResponse.json() as { data: { campaignName: string } };
      let taskResponse: Response;
      try {
        taskResponse = await fetch(`${contentTaskServiceUrl}/internal/tasks`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ title, campaignId, campaignName: campaignPayload.data.campaignName, deadline }),
          signal: AbortSignal.timeout(5000),
        });
      } catch {
        return json(response, 503, { success: false, message: "Content Task Service sedang tidak tersedia." });
      }
      const taskBody = await taskResponse.json();
      return json(response, taskResponse.status, taskBody);
    } catch (error) {
      serviceError(response, "content-task-process-service", error);
    }
  })();
});

server.listen(port, process.env.HOST || "127.0.0.1", () => console.log(`[content-task-process-service] listening on :${port}`));
