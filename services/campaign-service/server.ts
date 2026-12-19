import { createServer } from "node:http";
import { openDatabase, json, serviceError } from "../shared/http.js";

const db = openDatabase("CAMPAIGN_DB_PATH", "campaign-service.sqlite");
db.exec(`
  CREATE TABLE IF NOT EXISTS campaigns (
    campaign_id TEXT PRIMARY KEY,
    campaign_name TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status = 'ACTIVE')
  );
`);
const addCampaign = db.prepare("INSERT OR IGNORE INTO campaigns (campaign_id, campaign_name, status) VALUES (?, ?, 'ACTIVE')");
[
  ["CAM-001", "Kampanye Promosi Akhir Tahun"],
  ["CAM-002", "Peluncuran Produk Baru"],
  ["CAM-003", "Cerita Pelanggan"],
].forEach(([id, name]) => addCampaign.run(id, name));

const port = Number(process.env.PORT || 4101);
const server = createServer((request, response) => {
  try {
    const url = new URL(request.url || "/", `http://${request.headers.host || "localhost"}`);
    if (request.method === "GET" && url.pathname === "/health") return json(response, 200, { success: true, service: "campaign-service" });
    if (request.method === "GET" && url.pathname === "/api/v1/campaigns") {
      const data = db.prepare("SELECT campaign_id AS campaignId, campaign_name AS campaignName, status FROM campaigns ORDER BY campaign_id").all();
      return json(response, 200, { success: true, data });
    }
    const match = url.pathname.match(/^\/internal\/campaigns\/([^/]+)$/);
    if (request.method === "GET" && match) {
      const campaign = db.prepare("SELECT campaign_id AS campaignId, campaign_name AS campaignName, status FROM campaigns WHERE campaign_id = ?").get(decodeURIComponent(match[1]));
      if (!campaign) return json(response, 404, { success: false, message: "Kampanye tidak ditemukan." });
      return json(response, 200, { success: true, data: campaign });
    }
    return json(response, 404, { success: false, message: "Endpoint kampanye tidak ditemukan." });
  } catch (error) {
    return serviceError(response, "campaign-service", error);
  }
});

server.listen(port, process.env.HOST || "127.0.0.1", () => console.log(`[campaign-service] listening on :${port}`));
