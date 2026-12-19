import { NextRequest } from "next/server";
import { proxyToService } from "@/lib/service-proxy";

export const runtime = "nodejs";

export function GET(request: NextRequest) {
  return proxyToService(request, process.env.CAMPAIGN_SERVICE_URL || "http://127.0.0.1:4101", "/api/v1/campaigns");
}
