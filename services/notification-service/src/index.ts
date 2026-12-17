import { parsePort } from "@shopflow/shared";
import { createApp, ensureReady } from "./app.js";

async function main(): Promise<void> {
  try {
    await ensureReady();
    const app = createApp();
    const port = parsePort("NOTIFY_PORT", 3005);
    app.listen(port, () => {
      console.log(`[notification-service] Listening on http://localhost:${port}`);
    });
  } catch (err) {
    console.error("[notification-service] Failed to start:", err instanceof Error ? err.message : err);
    process.exit(1);
  }
}

main();