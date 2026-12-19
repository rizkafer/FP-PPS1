import { NextRequest } from "next/server";
import { proxyToService } from "@/lib/service-proxy";

export const runtime = "nodejs";

export function POST(request: NextRequest) {
  return proxyToService(request, process.env.CONTENT_TASK_PROCESS_SERVICE_URL || "http://127.0.0.1:4103", "/api/v1/content-task-processes");
}
