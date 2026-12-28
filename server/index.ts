import { config } from "./config";
import { AppDatabase } from "./db";
import { createApp } from "./app";
import { RequestScheduler } from "./services/rateLimiter";

const db = new AppDatabase(config.databasePath);
const scheduler = new RequestScheduler(config.lxns.minRequestIntervalMs);
const app = createApp(db, scheduler);

db.cleanup();
const cleanupTimer = setInterval(() => db.cleanup(), 30 * 60 * 1000);
cleanupTimer.unref();

const server = app.listen(config.port, config.host, () => {
  console.log(
    `[server] CHUNITHM ${config.reportYear} annual report listening on http://${config.host}:${config.port}`,
  );
  console.log(
    `[server] OAuth=${config.oauth.clientId ? "configured" : "not configured"} DeveloperAPI=${
      config.lxns.developerApiKey ? "configured" : "not configured"
    }`,
  );
  if (config.sessionSecretWasGenerated) {
    console.warn(
      "[server] SESSION_SECRET is not set; an ephemeral key was generated. OAuth sessions will be unreadable after restart.",
    );
  }
});

function shutdown(signal: string): void {
  console.log(`[server] ${signal} received, shutting down`);
  clearInterval(cleanupTimer);
  server.close(() => {
    db.close();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 5000).unref();
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
