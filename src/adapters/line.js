import { handleUserMessage } from "../core/ai.js";
import { formatHelp } from "../core/format.js";

const QUICK_REPLY = {
  items: [
    { type: "action", action: { type: "message", label: "🏆 強勢陣容", text: "陣容" } },
    { type: "action", action: { type: "message", label: "🔮 神器排行", text: "神器排行" } },
    { type: "action", action: { type: "message", label: "🆕 新賽季", text: "新賽季" } },
    { type: "action", action: { type: "message", label: "🛡️ 裝備排行", text: "裝備排行" } },
    { type: "action", action: { type: "message", label: "❓ 說明", text: "幫助" } },
  ],
};

function uint8ToBase64(bytes) {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

export async function verifyLineSignature(rawBody, signature, channelSecret) {
  if (!signature || !channelSecret) return false;
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(channelSecret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sigBuf = await crypto.subtle.sign("HMAC", key, enc.encode(rawBody));
  const expected = uint8ToBase64(new Uint8Array(sigBuf));
  return expected === signature;
}

function tierColor(tier) {
  if (tier === "S") return "#D9383A";
  if (tier === "A") return "#7C3AED";
  if (tier === "B") return "#2563EB";
  return "#4B5563";
}

function buildCompsFlex(res) {
  const comps = (res?.tftAcademy || []).slice(0, 6);
  if (comps.length === 0) return null;

  const bubbles = comps.map((c) => {
    const carryLines = c.carries.slice(0, 2).map((u) => ({
      type: "text",
      text: `• ${u.nameTw}: ${u.items.map((i) => i.split("(")[0]).join(" / ")}`,
      size: "xs",
      color: "#374151",
      wrap: true,
    }));

    const statsText = c.metaStats
      ? `均名 ${c.metaStats.avg} ｜ 前四 ${c.metaStats.top4Rate}% ｜ 吃雞 ${c.metaStats.winRate}%`
      : c.style || "TFTAcademy Meta";

    return {
      type: "bubble",
      size: "kilo",
      header: {
        type: "box",
        layout: "horizontal",
        backgroundColor: tierColor(c.tier),
        paddingAll: "12px",
        contents: [
          {
            type: "text",
            text: `[${c.tier}] ${c.title}`,
            color: "#FFFFFF",
            weight: "bold",
            size: "sm",
            wrap: true,
            flex: 1,
          },
        ],
      },
      body: {
        type: "box",
        layout: "vertical",
        spacing: "sm",
        paddingAll: "12px",
        contents: [
          {
            type: "text",
            text: `${c.style || "Meta"} ${c.difficulty ? `· ${c.difficulty}` : ""}`.trim(),
            size: "xs",
            color: "#6B7280",
          },
          {
            type: "text",
            text: statsText,
            size: "xs",
            weight: "bold",
            color: "#111827",
            wrap: true,
          },
          { type: "separator", margin: "sm" },
          ...(carryLines.length > 0
            ? carryLines
            : [{ type: "text", text: c.finalBoard.slice(0, 6).map((x) => x.split("(")[0]).join("、"), size: "xs", wrap: true }]),
        ],
      },
      footer: {
        type: "box",
        layout: "horizontal",
        spacing: "sm",
        paddingAll: "8px",
        contents: [
          {
            type: "button",
            style: "secondary",
            height: "sm",
            action: {
              type: "message",
              label: "問營運細節",
              text: `請用繁體中文詳細介紹 ${c.title} 這套陣容的過渡、裝備與海克斯`,
            },
          },
          ...(c.url
            ? [
                {
                  type: "button",
                  style: "link",
                  height: "sm",
                  action: { type: "uri", label: "攻略原頁", uri: c.url },
                },
              ]
            : []),
        ],
      },
    };
  });

  return {
    type: "flex",
    altText: `TFT ${res.setId} 當季強勢陣容排行`,
    contents: { type: "carousel", contents: bubbles },
    quickReply: QUICK_REPLY,
  };
}

function buildItemFlex(res) {
  if (!res?.found || !res.item) return null;
  const it = res.item;
  const holdersText =
    it.bestHolders.length > 0
      ? it.bestHolders
          .slice(0, 4)
          .map((h) => `${h.nameTw}(${h.cost}費)`)
          .join("、")
      : "視當局陣容配置";

  const compsSection =
    it.recommendedComps.length > 0
      ? it.recommendedComps.slice(0, 3).map((c) => ({
          type: "text",
          text: `• [${c.tier}] ${c.title}（給 ${c.holderTw}）`,
          size: "xs",
          color: "#1F2937",
          wrap: true,
        }))
      : [{ type: "text", text: "• 可自由搭配對應輸出／坦克核心", size: "xs", color: "#6B7280" }];

  const statsLine = it.metaStats
    ? `MetaTFT：均名 ${it.metaStats.avg} ｜ 前四 ${it.metaStats.top4Rate}% ｜ 吃雞 ${it.metaStats.winRate}%`
    : null;

  return {
    type: "flex",
    altText: `${it.nameTw} (${it.nameEn}) 神器/裝備資訊`,
    contents: {
      type: "bubble",
      header: {
        type: "box",
        layout: "vertical",
        backgroundColor: it.isArtifact ? "#6D28D9" : "#1D4ED8",
        paddingAll: "14px",
        contents: [
          {
            type: "text",
            text: it.isArtifact ? "🔮 神器 ARTIFACT" : `🛡️ 裝備 ${it.category.toUpperCase()}`,
            color: "#DDD6FE",
            size: "xxs",
            weight: "bold",
          },
          {
            type: "text",
            text: `${it.nameTw} (${it.nameEn})`,
            color: "#FFFFFF",
            size: "md",
            weight: "bold",
            wrap: true,
          },
        ],
      },
      body: {
        type: "box",
        layout: "vertical",
        spacing: "sm",
        paddingAll: "14px",
        contents: [
          ...(it.statLineTw?.trim()
            ? [{ type: "text", text: it.statLineTw.trim(), size: "xs", color: "#4F46E5", weight: "bold", wrap: true }]
            : []),
          ...(statsLine
            ? [{ type: "text", text: statsLine, size: "xs", color: "#111827", weight: "bold", wrap: true }]
            : []),
          { type: "text", text: it.descTw || it.descEn || "-", size: "xs", color: "#374151", wrap: true },
          { type: "separator", margin: "md" },
          { type: "text", text: "👤 最適合攜帶者", size: "xs", weight: "bold", color: "#111827" },
          { type: "text", text: holdersText, size: "xs", color: "#374151", wrap: true },
          { type: "text", text: "♟️ 拿到推薦玩這些陣容", size: "xs", weight: "bold", color: "#111827", margin: "sm" },
          ...compsSection,
        ],
      },
    },
    quickReply: QUICK_REPLY,
  };
}

function stripMarkdownForLine(text = "") {
  return String(text)
    .replace(/^#{1,6}\s+/gm, "【")
    .replace(/^(【[^\n]+)$/gm, (line) => (line.includes("】") ? line : `${line}】`))
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/__([^_]+)__/g, "$1")
    .replace(/^---+$/gm, "──────────")
    .trim();
}

function buildLineMessages(result) {
  if (result.kind === "comps" && result.data) {
    const flex = buildCompsFlex(result.data);
    if (flex) return [flex];
  }
  if (result.kind === "item" && result.data?.found) {
    const flex = buildItemFlex(result.data);
    if (flex) return [flex];
  }
  const cleanText = stripMarkdownForLine(result.text || "查詢完成，但沒有可顯示內容。").slice(0, 4900);
  return [{ type: "text", text: cleanText, quickReply: QUICK_REPLY }];
}

async function startLineLoading(userId, accessToken) {
  if (!userId || !accessToken) return;
  try {
    await fetch("https://api.line.me/v2/bot/chat/loading/start", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({ chatId: userId, loadingSeconds: 20 }),
      signal: AbortSignal.timeout(1500),
    });
  } catch {
    // Loading animation is best-effort
  }
}

async function replyLine(replyToken, messages, accessToken, fallbackPlainText = null) {
  const res = await fetch("https://api.line.me/v2/bot/message/reply", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ replyToken, messages }),
  });
  if (!res.ok) {
    const errText = await res.text();
    console.error(`[line] Reply API failed (${res.status}): ${errText}`);
    // If a Flex Message was rejected (e.g. HTTP 400 validation), retry once with plain text!
    if (fallbackPlainText && messages[0]?.type === "flex") {
      const clean = stripMarkdownForLine(fallbackPlainText).slice(0, 4900);
      await fetch("https://api.line.me/v2/bot/message/reply", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          replyToken,
          messages: [{ type: "text", text: clean, quickReply: QUICK_REPLY }],
        }),
      });
    }
  }
}

export async function handleLineWebhook(request, env, ctx, loadData) {
  const rawBody = await request.text();
  const signature = request.headers.get("x-line-signature") || "";

  if (env.LINE_CHANNEL_SECRET) {
    const valid = await verifyLineSignature(rawBody, signature, env.LINE_CHANNEL_SECRET);
    if (!valid) {
      return new Response("Invalid LINE signature", { status: 401 });
    }
  }

  let payload;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return new Response("Bad JSON", { status: 400 });
  }

  const events = payload.events || [];
  if (events.length === 0) {
    // LINE webhook verification sends an empty events array
    return new Response("OK", { status: 200 });
  }

  const processEvents = async () => {
    const data = await loadData();
    await Promise.all(
      events.map(async (event) => {
        if (!event.replyToken) return;

        if (event.type === "follow") {
          await replyLine(
            event.replyToken,
            [{ type: "text", text: formatHelp(data.meta), quickReply: QUICK_REPLY }],
            env.LINE_CHANNEL_ACCESS_TOKEN
          );
          return;
        }

        if (event.type === "message" && event.message?.type === "text") {
          const userText = event.message.text.trim();
          // Show native LINE typing dots ("...") immediately while processing
          startLineLoading(event.source?.userId, env.LINE_CHANNEL_ACCESS_TOKEN);
          try {
            const result = await handleUserMessage(data, userText, env);
            const messages = buildLineMessages(result);
            await replyLine(event.replyToken, messages, env.LINE_CHANNEL_ACCESS_TOKEN, result.text);
          } catch (err) {
            console.error("[line] Error handling message:", err);
            await replyLine(
              event.replyToken,
              [{ type: "text", text: "⚠️ 查詢時發生錯誤，請稍後再試或改用「陣容」「神器排行」。", quickReply: QUICK_REPLY }],
              env.LINE_CHANNEL_ACCESS_TOKEN
            );
          }
        }
      })
    );
  };

  if (ctx?.waitUntil) {
    ctx.waitUntil(processEvents());
  } else {
    await processEvents();
  }

  return new Response("OK", { status: 200 });
}
