#!/usr/bin/env node
/**
 * Local interactive CLI tester for TFT Bot.
 * Usage:
 *   npm run chat
 *   node scripts/chat-local.mjs "惡鯊火箭"
 */

import fs from "node:fs/promises";
import path from "node:path";
import readline from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import { fileURLToPath } from "node:url";
import { handleUserMessage } from "../src/core/ai.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");

async function loadDotEnv() {
  const envPath = path.join(ROOT_DIR, ".env");
  try {
    const raw = await fs.readFile(envPath, "utf8");
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eq = trimmed.indexOf("=");
      if (eq <= 0) continue;
      const key = trimmed.slice(0, eq).trim();
      const val = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
      if (!(key in process.env) && val) process.env[key] = val;
    }
  } catch {
    // No .env file yet — fine!
  }
}

async function main() {
  await loadDotEnv();
  const dataPath = path.join(ROOT_DIR, "data", "tft-data.json");
  let data;
  try {
    data = JSON.parse(await fs.readFile(dataPath, "utf8"));
  } catch {
    console.error("找不到 data/tft-data.json，請先執行：npm run sync");
    process.exit(1);
  }

  const singleQuery = process.argv.slice(2).join(" ").trim();
  if (singleQuery) {
    const res = await handleUserMessage(data, singleQuery, process.env);
    console.log(res.text);
    return;
  }

  console.log(`♟️ TFT Bot 本機測試模式｜賽季：Set ${data.meta.setNumber} (${data.meta.setId})`);
  console.log(
    `AI 模式：${process.env.GEMINI_API_KEY ? `已啟用 (${process.env.GEMINI_MODEL || "gemini-3-flash-preview"})` : "未設定 GEMINI_API_KEY（目前為精準速查模式）"}`
  );
  console.log("輸入「陣容」「神器排行」「新賽季」「阿璃」「惡鯊火箭」「翻譯 Fishbones」測試，輸入 exit 離開。\n");

  const rl = readline.createInterface({ input, output });
  try {
    while (true) {
      const q = (await rl.question("你 > ")).trim();
      if (!q) continue;
      if (/^(exit|quit|q)$/i.test(q)) break;
      const res = await handleUserMessage(data, q, process.env);
      console.log(`\n${res.text}\n`);
    }
  } finally {
    rl.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
