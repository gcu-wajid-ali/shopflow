import { parsePort } from "@shopflow/shared";
import { createApp, ensureReady } from "./app.js";

async function main(): Promise<void> {
  try {
    await ensureReady();
    const app = createApp();
    const port = parsePort("CATALOG_PORT", 3002);
    app.listen(port, () => {
      console.log(`[catalog-service] Listening on http://localhost:${port}`);
    });
  } catch (err) {
    console.error("[catalog-service] Failed to start:", err instanceof Error ? err.message : err);
    process.exit(1);
  }
}

main();