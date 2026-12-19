import { NextRequest, NextResponse } from "next/server";

export async function proxyToService(request: NextRequest, baseUrl: string, path: string) {
  const query = request.nextUrl.search;
  const target = `${baseUrl.replace(/\/$/, "")}${path}${query}`;
  try {
    const body = request.method === "GET" || request.method === "HEAD" ? undefined : await request.text();
    const upstream = await fetch(target, {
      method: request.method,
      headers: body === undefined ? undefined : { "content-type": request.headers.get("content-type") || "application/json" },
      body,
      cache: "no-store",
      signal: AbortSignal.timeout(7000),
    });
    const content = await upstream.text();
    return new NextResponse(content, {
      status: upstream.status,
      headers: { "content-type": upstream.headers.get("content-type") || "application/json; charset=utf-8", "cache-control": "no-store" },
    });
  } catch {
    return NextResponse.json({ success: false, message: "Layanan backend sedang tidak tersedia." }, { status: 503 });
  }
}
