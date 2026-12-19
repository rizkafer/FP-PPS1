import { mkdirSync } from "node:fs";
import path from "node:path";
import type { IncomingMessage, ServerResponse } from "node:http";
import { DatabaseSync } from "node:sqlite";

export function json(response: ServerResponse, status: number, payload: unknown) {
  response.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
  response.end(JSON.stringify(payload));
}

export async function readJson(request: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

export function openDatabase(environmentKey: string, filename: string) {
  const filePath = process.env[environmentKey] || path.join(process.env.DATA_DIR || path.join(process.cwd(), "data"), filename);
  mkdirSync(path.dirname(filePath), { recursive: true });
  const db = new DatabaseSync(filePath);
  db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;");
  return db;
}

export function serviceError(response: ServerResponse, serviceName: string, error: unknown) {
  console.error(`[${serviceName}]`, error);
  json(response, 500, { success: false, message: `Terjadi kesalahan pada ${serviceName}.` });
}
