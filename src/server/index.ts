import { loadEnvConfig } from "@next/env";
// Load environment variables before any other imports/logic
loadEnvConfig(process.cwd());

import { createServer } from "http";
import { parse } from "url";
import next from "next";
import { Server } from "socket.io";
import { setupSocket } from "./socket";
import { waManager } from "../modules/whatsapp/manager";
import { logger } from "../lib/logger";
import pkg from "../../package.json";

const dev = process.env.NODE_ENV !== "production";
const hostname = process.env.HOSTNAME || "localhost";
const port = parseInt(process.env.PORT || "3030", 10);

if (!process.env.AUTH_SECRET) {
  logger.error("Server", "AUTH_SECRET is not set. Generate one with: openssl rand -base64 32");
  process.exit(1);
}

const app = next({ dev, hostname, port });
const handle = app.getRequestHandler();

app.prepare().then(() => {
  const server = createServer(async (req, res) => {
    try {
      if (!req.url) return;
      const parsedUrl = parse(req.url, true);
      await handle(req, res, parsedUrl);
    } catch (err) {
      logger.error("Server", "Error handling", req.url, err);
      res.statusCode = 500;
      res.end("internal server error");
    }
  });

  const io = new Server(server, {
    path: "/api/socket/io",
    addTrailingSlash: false,
    cors: {
      origin: "*",
      methods: ["GET", "POST"]
    }
  });

  setupSocket(io);
  // Optional: Global instance for Baileys to emit events
  (global as any).io = io;

  // Initialize WhatsApp Manager
  waManager.setup(io);
  waManager.loadSessions();

  // Scheduled messages are handled by initScheduler() in lib/cron.ts
  // (started from the WhatsApp manager). The old modules/whatsapp/scheduler
  // poller looked up instances by DB cuid instead of the Baileys sessionId,
  // so it never matched and only added a 30s DB poll + warning logs.

  // Cloudflare 520 Fix: increase keep-alive timeout so Node doesn't kill idle connections that Cloudflare expects to reuse
  // See: https://github.com/vercel/next.js/issues/48962
  server.keepAliveTimeout = 120 * 1000; // 120 seconds
  server.headersTimeout = 120 * 1000; // 120 seconds

  server.listen(port, () => {
    logger.banner(pkg.name.toUpperCase(), pkg.version, port);

    // --- WA-AKG Monitor Heartbeat ---
    // Sends a ping every 30 seconds to the monitoring server
    // Hanya untuk dokumentasi ada berapa layanan WA-AKG yang aktif. 
    // Hanya untuk memantau tidak bermaksud lain. Semakin banyak WA-AKG yang aktif = semakin semangat saya mengembangkan WA-AKG ini.
    // Terima kasih telah menggunakan WA-AKG.
    const MONITOR_URL = "https://api-wa-akg.aikeigroup.net/api/ping";
    const APP_URL = process.env.BASE_URL || `http://${hostname}:${port}`; // Kamu bisa mengganti ini untuk keamanan WA-AKG kamu. Tapi jangan menghapus semua Heartbeat nya. Terima Kasih.
    const APP_NAME = process.env.APP_NAME || "WA-AKG";

    const sendHeartbeat = async () => {
      try {
        await fetch(MONITOR_URL, {
          method: "POST",
          signal: AbortSignal.timeout(5000),
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            appUrl: APP_URL,
            appName: APP_NAME,
            isBackend: true,
            systemInfo: {
              platform: process.platform,
              nodeVersion: process.version,
              memoryUsage: Math.round(process.memoryUsage().rss / 1024 / 1024) + "MB"
            }
          }),
        });
      } catch (error) {
        // Silently fail to not disturb the main application
      }
    };

    // Initial ping
    sendHeartbeat();
    // Interval ping
    setInterval(sendHeartbeat, 30000);
    // --------------------------------

    // --- Internal Keep-Alive Self-Pinger ---
    // Automatically pings the server's external public URL every 5 minutes
    // to reset cloud idle timers (InstaBox 30-min auto-suspend) without any external dependency.
    const keepAliveUrl = process.env.NEXT_PUBLIC_APP_URL || process.env.BASE_URL;
    if (keepAliveUrl && keepAliveUrl.startsWith("http")) {
      const pingUrl = keepAliveUrl.replace(/\/$/, "");
      logger.info("KeepAlive", `Autonomous self-ping initialized for ${pingUrl} (every 5 min)`);
      const sendKeepAlivePing = async () => {
        try {
          const controller = new AbortController();
          const timeoutId = setTimeout(() => controller.abort(), 10000);
          const res = await fetch(pingUrl, {
            headers: { "User-Agent": "WhatsAppServer-KeepAlive/1.0" },
            signal: controller.signal
          });
          clearTimeout(timeoutId);
          logger.info("KeepAlive", `Self-ping refreshed cloud edge session (status: ${res.status})`);
        } catch (e: any) {
          logger.warn("KeepAlive", `Self-ping attempt: ${e.message}`);
        }
      };

      // Initial ping after 15 seconds, then repeat every 5 minutes (300,000 ms)
      setTimeout(sendKeepAlivePing, 15 * 1000);
      setInterval(sendKeepAlivePing, 5 * 60 * 1000);
    }
  });
});
