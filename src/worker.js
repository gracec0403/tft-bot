import bundledData from "../data/tft-data.json";
import { handleLineWebhook } from "./adapters/line.js";
import { handleDiscordWebhook } from "./adapters/discord.js";
import { handleUserMessage } from "./core/ai.js";

let cachedData = null;
let cachedAt = 0;
const CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutes in-isolate cache

async function loadTftData(env) {
  const now = Date.now();
  if (cachedData && now - cachedAt < CACHE_TTL_MS) {
    return cachedData;
  }

  if (env.DATA_URL) {
    try {
      const res = await fetch(env.DATA_URL, {
        cf: { cacheTtl: 1800, cacheEverything: true },
      });
      if (res.ok) {
        cachedData = await res.json();
        cachedAt = now;
        return cachedData;
      }
    } catch (err) {
      console.warn("[worker] Failed to fetch remote DATA_URL, using bundled data:", err.message);
    }
  }

  cachedData = bundledData;
  cachedAt = now;
  return cachedData;
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const loadData = () => loadTftData(env);

    if (url.pathname === "/" || url.pathname === "/health") {
      const data = await loadData();
      return Response.json({
        ok: true,
        service: "tft-bot",
        set: data.meta.setId,
        setNumber: data.meta.setNumber,
        syncedAt: data.meta.syncedAt,
        counts: data.meta.counts,
        aiEnabled: Boolean(env.GEMINI_API_KEY),
        lineEnabled: Boolean(env.LINE_CHANNEL_ACCESS_TOKEN),
        discordEnabled: Boolean(env.DISCORD_PUBLIC_KEY),
      });
    }

    if (url.pathname === "/webhook/line" && request.method === "POST") {
      return handleLineWebhook(request, env, ctx, loadData);
    }

    if (url.pathname === "/webhook/discord" && request.method === "POST") {
      return handleDiscordWebhook(request, env, ctx, loadData);
    }

    // Simple JSON endpoint for local testing / future web UI
    if (url.pathname === "/api/chat" && request.method === "POST") {
      const body = await request.json().catch(() => ({}));
      const message = String(body.message || "").trim();
      if (!message) return Response.json({ error: "Missing message" }, { status: 400 });
      const data = await loadData();
      const result = await handleUserMessage(data, message, env);
      return Response.json({
        set: data.meta.setId,
        kind: result.kind,
        reply: result.text,
      });
    }

    return new Response("Not Found", { status: 404 });
  },
};
