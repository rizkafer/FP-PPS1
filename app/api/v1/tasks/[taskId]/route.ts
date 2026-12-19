import { NextRequest } from "next/server";
import { proxyToService } from "@/lib/service-proxy";

export const runtime = "nodejs";

export async function GET(request: NextRequest, context: { params: Promise<{ taskId: string }> }) {
  const { taskId } = await context.params;
  return proxyToService(request, process.env.CONTENT_TASK_SERVICE_URL || "http://127.0.0.1:4102", `/internal/tasks/${encodeURIComponent(taskId)}`);
}
