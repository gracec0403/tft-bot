/**
 * Phase 2: Discord HTTP Interactions Adapter ($0 Serverless on Cloudflare Workers).
 * Shares the exact same core search & Gemini AI engine as LINE.
 *
 * Supported slash commands (to register when enabling Phase 2):
 *   /ask <question>    - Natural language TFT question
 *   /comps [tier]      - Current MetaTFT + TFTAcademy comps
 *   /champ <name>      - Champion ability, BiS items, comps
 *   /artifact <name>   - Artifact stats, best holders, comps
 *   /translate <term>  - Bidirectional TW <-> EN <-> CN translation
 *   /set               - New set onboarding overview
 */

import { handleUserMessage } from "../core/ai.js";

function hexToUint8Array(hex) {
  const arr = new Uint8Array(hex.length / 2);
  for (let i = 0; i < arr.length; i++) {
    arr[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return arr;
}

async function verifyDiscordSignature(rawBody, signature, timestamp, publicKey) {
  if (!signature || !timestamp || !publicKey) return false;
  try {
    const key = await crypto.subtle.importKey(
      "raw",
      hexToUint8Array(publicKey),
      { name: "Ed25519" },
      false,
      ["verify"]
    );
    const msg = new TextEncoder().encode(timestamp + rawBody);
    return await crypto.subtle.verify("Ed25519", key, hexToUint8Array(signature), msg);
  } catch {
    return false;
  }
}

function getOption(interaction, name) {
  return interaction.data?.options?.find((o) => o.name === name)?.value || "";
}

function mapSlashCommandToPrompt(interaction) {
  const cmd = interaction.data?.name;
  switch (cmd) {
    case "comps": {
      const tier = getOption(interaction, "tier");
      return tier ? `${tier}級陣容` : "陣容";
    }
    case "champ":
      return `角色 ${getOption(interaction, "name")}`;
    case "artifact":
      return `神器 ${getOption(interaction, "name")}`;
    case "translate":
      return `翻譯 ${getOption(interaction, "term")}`;
    case "set":
      return "新賽季";
    case "ask":
    default:
      return getOption(interaction, "question") || "幫助";
  }
}

export async function handleDiscordWebhook(request, env, ctx, loadData) {
  const rawBody = await request.text();
  const signature = request.headers.get("x-signature-ed25519") || "";
  const timestamp = request.headers.get("x-signature-timestamp") || "";

  const valid = await verifyDiscordSignature(rawBody, signature, timestamp, env.DISCORD_PUBLIC_KEY);
  if (!valid) {
    return new Response("Invalid Discord signature", { status: 401 });
  }

  const interaction = JSON.parse(rawBody);

  // Type 1: PING verification
  if (interaction.type === 1) {
    return Response.json({ type: 1 });
  }

  // Type 2: APPLICATION_COMMAND -> Defer response (type 5) so Gemini has >3s to respond
  if (interaction.type === 2) {
    const prompt = mapSlashCommandToPrompt(interaction);
    const appId = interaction.application_id || env.DISCORD_APPLICATION_ID;
    const token = interaction.token;

    const work = async () => {
      const data = await loadData();
      const result = await handleUserMessage(data, prompt, env);
      const content = String(result.text || "").slice(0, 1950);
      await fetch(`https://discord.com/api/v10/webhooks/${appId}/${token}/messages/@original`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content }),
      });
    };

    if (ctx?.waitUntil) ctx.waitUntil(work());
    else await work();

    return Response.json({ type: 5 });
  }

  return Response.json({ type: 4, data: { content: "不支援的互動類型。" } });
}
