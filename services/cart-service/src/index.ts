import { parsePort } from "@shopflow/shared";
import { createApp, ensureReady } from "./app.js";

async function main(): Promise<void> {
  try {
    await ensureReady();
    const app = createApp();
    const port = parsePort("CART_PORT", 3003);
    app.listen(port, () => {
      console.log(`[cart-service] Listening on http://localhost:${port}`);
    });
  } catch (err) {
    console.error("[cart-service] Failed to start:", err instanceof Error ? err.message : err);
    process.exit(1);
  }
}

main();