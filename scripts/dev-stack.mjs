import { spawn } from "node:child_process";
import path from "node:path";

const root = process.cwd();
const startMode = process.argv[2] === "start" ? "start" : "dev";
const defaults = {
  CAMPAIGN_SERVICE_URL: "http://127.0.0.1:4101",
  CONTENT_TASK_SERVICE_URL: "http://127.0.0.1:4102",
  CONTENT_TASK_PROCESS_SERVICE_URL: "http://127.0.0.1:4103",
};
const processes = [];
let stopping = false;

function launch(label, command, args, env = {}) {
  const child = spawn(command, args, { cwd: root, env: { ...process.env, ...defaults, ...env }, stdio: "inherit" });
  processes.push({ label, child });
  child.on("exit", (code, signal) => {
    if (code !== 0 && !signal) {
      console.error(`${label} exited with code ${code}. Stopping the stack.`);
      stop(code || 1);
    }
  });
  return child;
}

const campaign = launch("campaign-service", process.execPath, [path.join(root, "dist/services/campaign-service/server.js")], { PORT: "4101", HOST: "127.0.0.1" });
const tasks = launch("content-task-service", process.execPath, [path.join(root, "dist/services/content-task-service/server.js")], { PORT: "4102", HOST: "127.0.0.1" });

async function waitUntilHealthy(child, url, label) {
  for (let attempt = 0; attempt < 80; attempt += 1) {
    if (child.exitCode !== null) throw new Error(`${label} exited before becoming healthy.`);
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(500) });
      if (response.ok) return;
    } catch { /* Service belum siap. */ }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`${label} did not become healthy within 20 seconds.`);
}

try {
  await Promise.all([
    waitUntilHealthy(campaign, "http://127.0.0.1:4101/health", "campaign-service"),
    waitUntilHealthy(tasks, "http://127.0.0.1:4102/health", "content-task-service"),
  ]);
  const processService = launch("content-task-process-service", process.execPath, [path.join(root, "dist/services/content-task-process-service/server.js")], { PORT: "4103", HOST: "127.0.0.1" });
  await waitUntilHealthy(processService, "http://127.0.0.1:4103/health", "content-task-process-service");
  launch("next-web", process.execPath, [path.join(root, "node_modules/next/dist/bin/next"), startMode, "--hostname", "127.0.0.1"]);
} catch (error) {
  console.error(error);
  stop(1);
}

function stop(exitCode = 0) {
  if (stopping) return;
  stopping = true;
  for (const { child } of processes) if (child.exitCode === null) child.kill("SIGTERM");
  setTimeout(() => process.exit(exitCode), 300);
}
process.on("SIGINT", () => stop(0));
process.on("SIGTERM", () => stop(0));
