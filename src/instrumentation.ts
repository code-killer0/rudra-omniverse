export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const dns = await import("node:dns");
    dns.setDefaultResultOrder("ipv4first");
  }

  if (
    process.env.NEXT_RUNTIME === "nodejs" &&
    process.env.ENABLE_EMBEDDED_WORKER !== "false" &&
    process.env.NEXT_PHASE !== "phase-production-build"
  ) {
    const { startPublishWorker } = await import("@/workers/publish.worker");
    try {
      startPublishWorker();
    } catch (err) {
      console.error("[Instrumentation] Failed to start BullMQ worker:", err);
    }
  }
}
