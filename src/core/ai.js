import { expandAlias } from "./aliases.js";
import { createSearchEngine } from "./search.js";
import {
  formatChampionCard,
  formatCompDetail,
  formatCompsList,
  formatHelp,
  formatItemCard,
  formatSetOverview,
  formatTopArtifacts,
  formatTopItems,
  formatTraitCard,
  formatTranslation,
} from "./format.js";

const GEMINI_TOOLS = [
  {
    functionDeclarations: [
      {
        name: "get_set_overview",
        description:
          "取得當前賽季（當季 Set）的整體介紹：包含賽季編號、S/A級強勢陣容、主要羈絆、所有4費與5費核心角色、以及當季最強神器。當使用者想認識新賽季或問整體環境時呼叫。",
        parameters: { type: "OBJECT", properties: {} },
      },
      {
        name: "search_comps",
        description:
          "查詢當季 TFTAcademy 與 MetaTFT 陣容攻略。可依強度(tier: S/A/B)、指定角色(champion)、羈絆(trait)、神器(artifact)或關鍵字(query)篩選。",
        parameters: {
          type: "OBJECT",
          properties: {
            tier: { type: "STRING", description: "S, A, B 等強度階級" },
            champion: { type: "STRING", description: "角色中文或英文名稱" },
            trait: { type: "STRING", description: "羈絆中文或英文名稱" },
            artifact: { type: "STRING", description: "神器中文或英文名稱（查拿到該神器可玩什麼陣容）" },
            query: { type: "STRING", description: "其他陣容名稱或關鍵字" },
          },
        },
      },
      {
        name: "get_comp_detail",
        description:
          "查詢單一指定陣容的完整攻略細節，包含最終成型全部角色、前期過渡陣容、核心主C裝備、推薦增幅裝置與階段營運重點（例如 'Ashe Lulu'、'Ahri Alune'、'Hyperpop Reroll'）。",
        parameters: {
          type: "OBJECT",
          properties: {
            query: { type: "STRING", description: "陣容名稱（中或英文）" },
          },
          required: ["query"],
        },
      },
      {
        name: "get_champion_info",
        description:
          "查詢當季單一角色的完整資料：費用、羈絆、技能（繁中與英文）、基礎數值、MetaTFT 均名與最佳出裝(BiS)、契合神器、以及所屬當季陣容。",
        parameters: {
          type: "OBJECT",
          properties: {
            query: { type: "STRING", description: "角色名稱（支援繁中、簡中、英文）" },
          },
          required: ["query"],
        },
      },
      {
        name: "get_item_or_artifact_info",
        description:
          "查詢當季裝備或神器的詳細效果、屬性、合成配方、MetaTFT 勝率數據、最適合攜帶者(bestHolders)、以及拿到這件裝備/神器時推薦玩的當季陣容。",
        parameters: {
          type: "OBJECT",
          properties: {
            query: { type: "STRING", description: "裝備或神器名稱（支援繁中、陸服俗稱如羊刀/魚骨頭、英文縮寫如IE/JG）" },
          },
          required: ["query"],
        },
      },
      {
        name: "get_top_artifacts",
        description: "查詢當季 MetaTFT 數據排名前幾強的神器列表，以及每件神器的最佳攜帶者與對應陣容。",
        parameters: {
          type: "OBJECT",
          properties: {
            limit: { type: "INTEGER", description: "回傳筆數，預設 10" },
          },
        },
      },
      {
        name: "get_top_items",
        description: "查詢當季最強的合成裝備或紋章統計排行。",
        parameters: {
          type: "OBJECT",
          properties: {
            category: { type: "STRING", description: "craftable, artifact, emblem, radiant" },
            limit: { type: "INTEGER", description: "回傳筆數，預設 10" },
          },
        },
      },
      {
        name: "get_trait_info",
        description: "查詢當季羈絆的效果說明、觸發人數門檻、以及該羈絆底下所有當季角色。",
        parameters: {
          type: "OBJECT",
          properties: {
            query: { type: "STRING", description: "羈絆名稱（繁中、簡中或英文）" },
          },
          required: ["query"],
        },
      },
      {
        name: "translate_term",
        description: "雙向翻譯任何當季 TFT 專有名詞（角色、裝備、神器、羈絆、增幅裝置），提供台服繁中、英文原名、陸服譯名對照。",
        parameters: {
          type: "OBJECT",
          properties: {
            query: { type: "STRING", description: "要翻譯的中文或英文名詞" },
          },
          required: ["query"],
        },
      },
    ],
  },
];

function buildSystemInstruction(meta) {
  return `你是專屬的聯盟戰棋（TFT）實戰顧問與翻譯助手，目前資料已鎖定在最新賽季 **Set ${meta.setNumber} (${meta.setId})**，資料來源為 MetaTFT 與 TFTAcademy（同步時間：${meta.syncedAt}）。

核心規則（務必嚴格遵守）：
1. **絕對禁止憑記憶編造或混入舊賽季資訊**：所有角色、技能、羈絆、裝備、神器、陣容都必須透過提供的工具（function calls）查詢當季資料庫。如果工具回傳找不到，直接誠實告知「在當前賽季 (${meta.setId}) 找不到這個項目」，絕不自行腦補。
2. **中英雙語清晰對照**：使用台灣玩家習慣的繁體中文回答，提到角色、羈絆、裝備、神器或陣容名稱時，務必附上英文原名，例如「阿璃 (Ahri)」、「惡鯊火箭 (Fishbones)」、「精進之矛 (Spear of Shojin)」。
3. **實戰導向、LINE 好讀排版**：回覆請控制在 300～450 字以內，重點放最前面，善用 Emoji 與條列式，不要使用雙星號粗體或井字號標題等 Markdown 語法（聊天軟體不會渲染星號，請改用【標題】或 Emoji）。
4. **主動串聯資訊**：問神器時同時說明「誰最合適＋可轉什麼陣容」；問角色時說明「技能重點＋核心裝備＋推薦陣容」；問新賽季時有條理地分塊帶使用者認識。`;
}

/**
 * Instant deterministic fast-path for common quick queries (0ms AI latency, $0 Gemini quota).
 * Returns { text, card } if handled directly, or null to fall through to Gemini AI.
 */
export function tryFastPath(engine, rawInput) {
  const input = String(rawInput || "").trim();
  const lower = input.toLowerCase();

  if (!input || /^(help|幫助|指令|選單|menu|\?|？)$/i.test(input)) {
    return { kind: "help", text: formatHelp(engine.meta) };
  }
  if (/^(新賽季|賽季介紹|賽季導覽|導覽|set|overview)$/i.test(input)) {
    const ov = engine.getSetOverview();
    return { kind: "overview", data: ov, text: formatSetOverview(ov) };
  }
  // Single-letter or tier comp list queries: "S", "A", "B", "C", "B級", "B級陣容", "S-tier"
  const tierOnly = input.match(/^([SABCDX])(?:級|\s*-?\s*tier)?(?:\s*陣容)?$/i);
  if (tierOnly) {
    const tier = tierOnly[1].toUpperCase();
    const res = engine.getComps({ tier, limit: 12 });
    return { kind: "comps", data: res, text: formatCompsList(res, `🏆 當季 ${tier} 級陣容（TFTAcademy + MetaTFT）`) };
  }

  if (/^(陣容|強勢陣容|meta|comps|tier\s*list|t0)$/i.test(input)) {
    const res = engine.getComps({ limit: 10 });
    return { kind: "comps", data: res, text: formatCompsList(res) };
  }
  if (/^(神器|神器排行|最強神器|artifacts?)$/i.test(input)) {
    const list = engine.getTopArtifacts(10);
    return { kind: "top_artifacts", data: list, text: formatTopArtifacts(list, engine.meta.setId) };
  }
  if (/^(裝備|裝備排行|最強裝備|items?)$/i.test(input)) {
    const list = engine.getTopItems("craftable", 10);
    return { kind: "top_items", data: list, text: formatTopItems(list, engine.meta.setId) };
  }

  // Comp detail request: "[B] Ashe Lulu (2-Cost Reroll)", "給我 ... 的陣容", "陣容 Ashe Lulu"
  // Note: if the user explicitly asks to translate/explain tips in Chinese ("詳細介紹 ... 過渡"),
  // let it fall through to single-shot Gemini with pre-fetched comp data!
  const wantsAiExplain = /詳細介紹|講解|翻譯|解釋|比較|建議|怎麼轉|好不好/.test(input);
  if (
    !wantsAiExplain &&
    (/^\[[SABCDX]\]/i.test(input) ||
      /(?:^陣容\s+.+|給我.+陣容|.+的陣容$|^comp\s+.+)/i.test(input))
  ) {
    const compRes = engine.getCompDetail(input);
    if (compRes.found) {
      return { kind: "comp_detail", data: compRes, text: formatCompDetail(compRes) };
    }
  }

  // Direct comp title match (e.g., user types "Ashe Lulu", "Ahri Alune", "Hyperpop Reroll")
  if (!wantsAiExplain && input.length <= 40 && !/[?？嗎呢什麼怎麼哪個可以]/.test(input)) {
    const compRes = engine.getCompDetail(input);
    if (compRes.found) {
      return { kind: "comp_detail", data: compRes, text: formatCompDetail(compRes) };
    }
  }

  // Explicit translate command: "翻譯 XXX" or "翻 XXX" or "tr XXX"
  const trMatch = input.match(/^(?:翻譯|翻|英文|中文|tr|translate)\s+(.+)$/i);
  if (trMatch) {
    const res = engine.translateTerm(trMatch[1].trim());
    return { kind: "translate", data: res, text: formatTranslation(res) };
  }

  // Explicit lookup command: "查 XXX" or "角色 XXX" or "神器 XXX" or "羈絆 XXX"
  const lookupMatch = input.match(/^(?:查|查詢|角色|英雄|神器|裝備|羈絆|champ|item|artifact|trait)\s+(.+)$/i);
  if (lookupMatch) {
    const target = lookupMatch[1].trim();
    if (/^(神器|裝備|item|artifact)/i.test(input)) {
      const res = engine.getItemOrArtifactInfo(target);
      return { kind: "item", data: res, text: formatItemCard(res) };
    }
    if (/^(羈絆|trait)/i.test(input)) {
      const res = engine.getTraitInfo(target);
      return { kind: "trait", data: res, text: formatTraitCard(res) };
    }
    if (/^(角色|英雄|champ)/i.test(input)) {
      const res = engine.getChampionInfo(target);
      return { kind: "champion", data: res, text: formatChampionCard(res) };
    }
    // Generic "查 XXX": try champion -> item/artifact -> trait -> translation
    const champ = engine.getChampionInfo(target);
    if (champ.found) return { kind: "champion", data: champ, text: formatChampionCard(champ) };
    const item = engine.getItemOrArtifactInfo(target);
    if (item.found) return { kind: "item", data: item, text: formatItemCard(item) };
    const trait = engine.getTraitInfo(target);
    if (trait.found) return { kind: "trait", data: trait, text: formatTraitCard(trait) };
    const tr = engine.translateTerm(target);
    return { kind: "translate", data: tr, text: formatTranslation(tr) };
  }

  // Single short term exact match (e.g., user just types "阿璃" or "惡鯊火箭" or "Fishbones" or "羊刀" or "魚骨頭")
  if (input.length >= 2 && input.length <= 18 && !/[?？嗎呢什麼怎麼哪個可以幫我介紹比較]/.test(input)) {
    const expandedLower = expandAlias(input).toLowerCase();
    const champ = engine.getChampionInfo(input);
    if (champ.found) {
      const exactChamp =
        champ.champion.nameTw.toLowerCase() === lower ||
        champ.champion.nameEn.toLowerCase() === lower ||
        champ.champion.nameCn.toLowerCase() === lower;
      if (exactChamp) return { kind: "champion", data: champ, text: formatChampionCard(champ) };
    }
    const item = engine.getItemOrArtifactInfo(input);
    if (item.found) {
      const exactItem =
        item.item.nameTw.toLowerCase() === lower ||
        item.item.nameEn.toLowerCase() === lower ||
        item.item.nameEn.toLowerCase() === expandedLower ||
        item.item.nameCn.toLowerCase() === lower;
      if (exactItem) return { kind: "item", data: item, text: formatItemCard(item) };
    }
    const trait = engine.getTraitInfo(input);
    if (trait.found) {
      const exactTrait =
        trait.trait.nameTw.toLowerCase() === lower ||
        trait.trait.nameEn.toLowerCase() === lower;
      if (exactTrait) return { kind: "trait", data: trait, text: formatTraitCard(trait) };
    }
  }

  return null;
}

function executeTool(engine, name, args = {}) {
  switch (name) {
    case "get_set_overview":
      return engine.getSetOverview();
    case "search_comps":
      return engine.getComps(args);
    case "get_comp_detail":
      return engine.getCompDetail(args.query || "");
    case "get_champion_info":
      return engine.getChampionInfo(args.query || "");
    case "get_item_or_artifact_info":
      return engine.getItemOrArtifactInfo(args.query || "");
    case "get_top_artifacts":
      return { setId: engine.meta.setId, artifacts: engine.getTopArtifacts(args.limit || 10) };
    case "get_top_items":
      return { setId: engine.meta.setId, items: engine.getTopItems(args.category || "craftable", args.limit || 10) };
    case "get_trait_info":
      return engine.getTraitInfo(args.query || "");
    case "translate_term":
      return engine.translateTerm(args.query || "");
    default:
      return { error: `Unknown tool: ${name}` };
  }
}

/**
 * Fallback deterministic response when GEMINI_API_KEY is not configured yet.
 */
function fallbackWithoutApiKey(engine, userText) {
  const compRes = engine.getCompDetail(userText);
  if (compRes.found) {
    return { kind: "comp_detail", data: compRes, text: formatCompDetail(compRes) };
  }
  const tr = engine.translateTerm(userText);
  if (tr.found && tr.matches.length > 0) {
    const top = tr.matches[0];
    if (top.type.startsWith("角色")) {
      return { kind: "champion", text: formatChampionCard(engine.getChampionInfo(top.nameEn)) };
    }
    if (top.type.startsWith("神器") || top.type.startsWith("裝備")) {
      return { kind: "item", text: formatItemCard(engine.getItemOrArtifactInfo(top.nameEn)) };
    }
    if (top.type.startsWith("羈絆")) {
      return { kind: "trait", text: formatTraitCard(engine.getTraitInfo(top.nameEn)) };
    }
  }
  return {
    kind: "notice",
    text: [
      "⚙️ 目前尚未設定 GEMINI_API_KEY，因此只能使用「精準速查模式」。",
      "你可以先試試這些指令（完全不需 AI Key）：",
      "• 「陣容」 / 「神器排行」 / 「新賽季」",
      "• 直接輸入角色或神器名稱（例如「阿璃」、「惡鯊火箭」、「Fishbones」、「羊刀」）",
      "• 「翻譯 <中或英文>」",
      "",
      "設定免費 Google AI Studio Key 後，就能自由用自然語言聊天提問！",
    ].join("\n"),
  };
}

export async function handleUserMessage(data, userText, env = {}) {
  const engine = createSearchEngine(data);

  // 1. Try instant deterministic fast-path first
  const fast = tryFastPath(engine, userText);
  if (fast) return fast;

  // 2. If no Gemini key, gracefully fall back to deterministic lookup
  const apiKey = env.GEMINI_API_KEY;
  if (!apiKey) {
    return fallbackWithoutApiKey(engine, userText);
  }

  // 3. Call Gemini API (free tier) grounded strictly in current-set data.
  // Fast-path pre-fetch injects relevant Set 19 data in <2ms -> 1 single ~2.5-3.5s Gemini call!
  // Enforces a hard 15s total deadline + local deterministic fallback so LINE NEVER gets left on read.
  const primaryModel = env.GEMINI_MODEL || "gemini-3.5-flash-lite";
  const fallbackModels = [
    ...new Set([
      primaryModel,
      "gemini-3.5-flash-lite",
      "gemini-flash-lite-latest",
      "gemini-3-flash-preview",
    ]),
  ];

  const pre = engine.extractRelevantContext(userText);
  const initialPrompt = pre
    ? `${userText}\n\n[以下是系統從當季 ${engine.meta.setId} 資料庫即時查到的完整資料，請直接根據這些資料用繁體中文回答並附英文原名，不需要重複呼叫工具]：\n${JSON.stringify(pre.payload).slice(0, 18000)}`
    : String(userText);

  const contents = [{ role: "user", parts: [{ text: initialPrompt }] }];
  const useTools = !pre;
  const deadline = Date.now() + 15500;

  function buildLocalFallback(noticePrefix) {
    if (pre?.ctx?.matchedComps?.length) {
      return { kind: "comp_detail", data: pre.ctx.matchedComps[0], text: `${noticePrefix}\n\n${formatCompDetail(pre.ctx.matchedComps[0])}` };
    }
    if (pre?.ctx?.matchedItems?.length) {
      const itRes = engine.getItemOrArtifactInfo(pre.ctx.matchedItems[0].apiName);
      if (itRes.found) return { kind: "item", data: itRes, text: `${noticePrefix}\n\n${formatItemCard(itRes)}` };
    }
    if (pre?.ctx?.matchedUnits?.length) {
      const uRes = engine.getChampionInfo(pre.ctx.matchedUnits[0].apiName);
      if (uRes.found) return { kind: "champion", data: uRes, text: `${noticePrefix}\n\n${formatChampionCard(uRes)}` };
    }
    if (pre?.ctx?.includeTopComps) {
      const cRes = engine.getComps({ limit: 8 });
      return { kind: "comps", data: cRes, text: `${noticePrefix}\n\n${formatCompsList(cRes)}` };
    }
    if (pre?.ctx?.includeSetOverview) {
      const ov = engine.getSetOverview();
      return { kind: "overview", data: ov, text: `${noticePrefix}\n\n${formatSetOverview(ov)}` };
    }
    return {
      kind: "error",
      text: `${noticePrefix}，請等幾秒後重試，或先用速查指令（如「陣容」「神器排行」「阿璃」「Ashe Lulu」）。`,
    };
  }

  async function callGeminiWithFallback(baseBody) {
    let lastStatus = 0;
    let lastErr = "";
    for (const model of fallbackModels) {
      const remaining = deadline - Date.now();
      if (remaining < 1500) {
        return { ok: false, status: 504, errText: "deadline exceeded" };
      }
      const perAttemptTimeout = Math.min(6500, remaining);
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const body = {
        ...baseBody,
        generationConfig: {
          ...baseBody.generationConfig,
          ...(model === "gemini-3-flash-preview"
            ? { thinkingConfig: { thinkingLevel: "minimal" } }
            : {}),
        },
      };
      try {
        const res = await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(perAttemptTimeout),
        });
        if (res.ok) return { ok: true, json: await res.json(), model };
        lastStatus = res.status;
        lastErr = await res.text();
        if (![400, 404, 429, 500, 502, 503, 504].includes(res.status)) break;
      } catch (err) {
        lastStatus = 504;
        lastErr = err?.message || "timeout";
      }
    }
    return { ok: false, status: lastStatus, errText: lastErr };
  }

  for (let round = 0; round < (useTools ? 2 : 1); round++) {
    const body = {
      systemInstruction: { parts: [{ text: buildSystemInstruction(engine.meta) }] },
      contents,
      ...(useTools ? { tools: GEMINI_TOOLS } : {}),
      generationConfig: {
        temperature: 0.2,
        maxOutputTokens: 700,
      },
    };

    const callRes = await callGeminiWithFallback(body);
    if (!callRes.ok) {
      const hint =
        callRes.status === 429
          ? "⚡ 問太快碰到免費 AI 頻率限制，先附上即時資料庫速查結果："
          : `⚡ AI 暫時忙碌 (${callRes.status})，先附上即時資料庫速查結果：`;
      return buildLocalFallback(hint);
    }

    const json = callRes.json;
    const candidate = json.candidates?.[0];
    const parts = candidate?.content?.parts || [];
    const fnCalls = parts.filter((p) => p.functionCall);

    if (fnCalls.length === 0) {
      const replyText = parts
        .map((p) => p.text || "")
        .join("")
        .trim();
      return {
        kind: "ai",
        text: replyText || "抱歉，這次沒有產生回覆，請換個方式再問一次！",
      };
    }

    // Append model's tool call turn + our tool responses
    contents.push({ role: "model", parts });
    const toolResponseParts = fnCalls.map((p) => {
      const { name, args } = p.functionCall;
      const result = executeTool(engine, name, args || {});
      return {
        functionResponse: {
          name,
          response: { result },
        },
      };
    });
    contents.push({ role: "user", parts: toolResponseParts });
  }

  return {
    kind: "ai",
    text: "查詢步驟較多，請把問題拆短一點（例如直接輸入角色名、神器名或「陣容」）！",
  };
}
