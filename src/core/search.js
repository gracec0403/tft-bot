import { TFT_ALIASES, expandAlias, normalizeText } from "./aliases.js";

function scoreMatch(queryNorm, candidates = []) {
  if (!queryNorm) return 0;
  let best = 0;
  for (const raw of candidates) {
    if (!raw) continue;
    const c = normalizeText(raw);
    if (!c) continue;
    if (c === queryNorm) return 100;
    if (queryNorm.length < 2) continue;
    if (c.startsWith(queryNorm)) best = Math.max(best, 85);
    else if (queryNorm.startsWith(c) && c.length >= 2) best = Math.max(best, 75);
    else if (c.includes(queryNorm)) best = Math.max(best, 65);
    else if (queryNorm.includes(c) && c.length >= 2) best = Math.max(best, 55);
  }
  return best;
}

function cleanCompQuery(raw = "") {
  return String(raw)
    .replace(/\[[SABCDX]\]/gi, " ")
    .replace(/\([^)]*(?:reroll|fast\s*\d|slow\s*roll|standard|tempo)[^)]*\)/gi, " ")
    .replace(/(?:請|幫我|給我|查|查詢|我想看|想看|顯示|列出|這套|的陣容|陣容詳情|陣容攻略|陣容|攻略|怎麼玩|細節)/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function searchCollection(list, query, getFields, limit = 5) {
  const expanded = expandAlias(query);
  const q1 = normalizeText(query);
  const q2 = normalizeText(expanded);
  const scored = [];
  for (const item of list) {
    const fields = getFields(item);
    const s = Math.max(scoreMatch(q1, fields), q2 !== q1 ? scoreMatch(q2, fields) : 0);
    if (s > 0) scored.push({ item, score: s });
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit);
}

export function createSearchEngine(data) {
  const itemByApi = new Map(data.items.map((i) => [i.apiName, i]));
  const unitByApi = new Map(data.units.map((u) => [u.apiName, u]));

  function resolveItemBrief(apiName) {
    const it = itemByApi.get(apiName);
    if (!it) return { apiName, nameTw: apiName, nameEn: apiName, isArtifact: false };
    return {
      apiName: it.apiName,
      nameTw: it.nameTw,
      nameEn: it.nameEn,
      isArtifact: it.isArtifact,
      category: it.category,
    };
  }

  function getSetOverview() {
    const sComps = data.comps.tftAcademy.filter((c) => c.tier === "S");
    const aComps = data.comps.tftAcademy.filter((c) => c.tier === "A").slice(0, 8);
    const topArtifacts = getTopArtifacts(6);
    const fourCosts = data.units
      .filter((u) => u.cost === 4)
      .sort((a, b) => (a.metaStats?.avg ?? 9) - (b.metaStats?.avg ?? 9))
      .map((u) => ({
        nameTw: u.nameTw,
        nameEn: u.nameEn,
        traits: u.traits.map((t) => `${t.nameTw}(${t.nameEn})`),
        role: u.role,
        avg: u.metaStats?.avg ?? null,
      }));
    const fiveCosts = data.units
      .filter((u) => u.cost >= 5)
      .sort((a, b) => a.cost - b.cost || (a.metaStats?.avg ?? 9) - (b.metaStats?.avg ?? 9))
      .map((u) => ({
        nameTw: u.nameTw,
        nameEn: u.nameEn,
        cost: u.cost,
        traits: u.traits.map((t) => `${t.nameTw}(${t.nameEn})`),
        avg: u.metaStats?.avg ?? null,
      }));
    const majorTraits = data.traits
      .filter((t) => t.units.length >= 3)
      .slice(0, 18)
      .map((t) => ({
        nameTw: t.nameTw,
        nameEn: t.nameEn,
        breakpoints: t.breakpoints,
        unitCount: t.units.length,
        descTw: t.descTw,
      }));

    return {
      meta: data.meta,
      sTierComps: sComps.map((c) => ({
        title: c.title,
        tier: c.tier,
        style: c.style,
        difficulty: c.difficulty,
        mainChampion: c.mainChampion,
        avg: c.metaStats?.avg ?? null,
      })),
      aTierComps: aComps.map((c) => ({
        title: c.title,
        tier: c.tier,
        style: c.style,
        mainChampion: c.mainChampion,
        avg: c.metaStats?.avg ?? null,
      })),
      fourCosts,
      fiveCosts,
      majorTraits,
      topArtifacts: topArtifacts.map((a) => ({
        nameTw: a.nameTw,
        nameEn: a.nameEn,
        avg: a.metaStats?.avg ?? null,
        top4Rate: a.metaStats?.top4Rate ?? null,
      })),
    };
  }

  function getChampionInfo(query) {
    const matches = searchCollection(
      data.units,
      query,
      (u) => [u.nameTw, u.nameEn, u.nameCn, u.apiName, u.assetName],
      5
    );
    if (matches.length === 0) {
      return { found: false, setId: data.meta.setId, query, message: `在當前賽季 (${data.meta.setId}) 中找不到角色「${query}」。` };
    }
    // On score ties (e.g., variant skins like Seraphine), prefer the unit with highest MetaTFT play count
    matches.sort((a, b) => b.score - a.score || (b.item.metaStats?.count || 0) - (a.item.metaStats?.count || 0));
    const u = matches[0].item;
    const topItems = (u.metaStats?.topItems || []).slice(0, 8).map(resolveItemBrief);
    // Find artifacts whose bestHolders include this unit
    const synergyArtifacts = data.items
      .filter((it) => it.isArtifact && it.bestHolders.some((h) => h.apiName === u.apiName))
      .sort((a, b) => (a.metaStats?.avg ?? 9) - (b.metaStats?.avg ?? 9))
      .slice(0, 5)
      .map((a) => ({
        nameTw: a.nameTw,
        nameEn: a.nameEn,
        avg: a.metaStats?.avg ?? null,
        statLineTw: a.statLineTw,
      }));

    // Also find MetaTFT comps featuring this champion
    const metatftComps = data.comps.metatft
      .filter((c) => c.units.some((x) => x.apiName === u.apiName))
      .slice(0, 4)
      .map((c) => ({
        titleTw: c.titleTw,
        titleEn: c.titleEn,
        avg: c.stats?.avg ?? null,
        top4Rate: c.stats?.top4Rate ?? null,
      }));

    return {
      found: true,
      setId: data.meta.setId,
      champion: {
        apiName: u.apiName,
        nameTw: u.nameTw,
        nameEn: u.nameEn,
        nameCn: u.nameCn,
        cost: u.cost,
        role: u.role,
        traits: u.traits,
        stats: u.stats,
        ability: u.ability,
        metaStats: u.metaStats
          ? {
              avg: u.metaStats.avg,
              pickRate: u.metaStats.pickRate,
              count: u.metaStats.count,
            }
          : null,
        topItems,
        synergyArtifacts,
        tftAcademyComps: u.comps,
        metatftComps,
      },
      otherMatches: matches.slice(1).map((m) => ({ nameTw: m.item.nameTw, nameEn: m.item.nameEn, cost: m.item.cost })),
    };
  }

  function getItemOrArtifactInfo(query) {
    const matches = searchCollection(
      data.items,
      query,
      (i) => [i.nameTw, i.nameEn, i.nameCn, i.apiName],
      5
    );
    if (matches.length === 0) {
      return { found: false, setId: data.meta.setId, query, message: `在當前賽季 (${data.meta.setId}) 中找不到裝備或神器「${query}」。` };
    }
    // Prefer artifact or craftable over obscure quest items on ties
    const prio = { artifact: 3, craftable: 2, emblem: 1, radiant: 1, support: 1, component: 0, other: -1 };
    matches.sort((a, b) => b.score - a.score || (prio[b.item.category] ?? 0) - (prio[a.item.category] ?? 0));
    const it = matches[0].item;
    const recipe = (it.composition || []).map(resolveItemBrief);

    return {
      found: true,
      setId: data.meta.setId,
      item: {
        apiName: it.apiName,
        nameTw: it.nameTw,
        nameEn: it.nameEn,
        nameCn: it.nameCn,
        category: it.category,
        isArtifact: it.isArtifact,
        recipe,
        statLineTw: it.statLineTw,
        statLineEn: it.statLineEn,
        descTw: it.descTw,
        descEn: it.descEn,
        metaStats: it.metaStats,
        bestHolders: it.bestHolders,
        recommendedComps: it.recommendedComps,
      },
      otherMatches: matches.slice(1, 4).map((m) => ({
        nameTw: m.item.nameTw,
        nameEn: m.item.nameEn,
        category: m.item.category,
      })),
    };
  }

  function getTopArtifacts(limit = 10) {
    return data.items
      .filter((i) => i.isArtifact)
      .sort((a, b) => (a.metaStats?.avg ?? 9) - (b.metaStats?.avg ?? 9))
      .slice(0, limit)
      .map((a) => ({
        nameTw: a.nameTw,
        nameEn: a.nameEn,
        statLineTw: a.statLineTw,
        descTw: a.descTw,
        metaStats: a.metaStats,
        bestHolders: a.bestHolders.slice(0, 4),
        recommendedComps: a.recommendedComps.slice(0, 3),
      }));
  }

  function getTopItems(category = "craftable", limit = 10) {
    return data.items
      .filter((i) => (category === "all" ? i.category !== "other" : i.category === category))
      .filter((i) => i.metaStats && i.metaStats.count >= 5000)
      .sort((a, b) => a.metaStats.avg - b.metaStats.avg)
      .slice(0, limit)
      .map((i) => ({
        nameTw: i.nameTw,
        nameEn: i.nameEn,
        category: i.category,
        metaStats: i.metaStats,
        bestHolders: i.bestHolders.slice(0, 3),
      }));
  }

  function getComps({ tier, champion, trait, artifact, query, limit = 8 } = {}) {
    let list = [...data.comps.tftAcademy];

    if (tier) {
      const t = String(tier).toUpperCase().replace(/[^SABCD]/g, "");
      if (t) list = list.filter((c) => c.tier === t);
    }

    if (artifact) {
      const artRes = getItemOrArtifactInfo(artifact);
      if (artRes.found) {
        const compIds = new Set(artRes.item.recommendedComps.map((c) => c.id));
        const holderApis = new Set(artRes.item.bestHolders.map((h) => h.apiName));
        list = list.filter(
          (c) => compIds.has(c.id) || c.carries.some((u) => holderApis.has(u.apiName))
        );
      }
    }

    if (champion) {
      const champRes = getChampionInfo(champion);
      if (champRes.found) {
        const api = champRes.champion.apiName;
        list = list.filter((c) => c.finalComp.some((u) => u.apiName === api));
      } else {
        const qn = normalizeText(champion);
        list = list.filter((c) =>
          c.finalComp.some((u) => normalizeText(u.nameTw).includes(qn) || normalizeText(u.nameEn).includes(qn))
        );
      }
    }

    if (trait) {
      const trRes = getTraitInfo(trait);
      if (trRes.found) {
        const memberSet = new Set(trRes.trait.units.map((u) => u.apiName));
        list = list
          .map((c) => ({ c, count: c.finalComp.filter((u) => memberSet.has(u.apiName)).length }))
          .filter((x) => x.count >= 2)
          .sort((a, b) => b.count - a.count)
          .map((x) => x.c);
      }
    }

    if (query) {
      const qn = normalizeText(expandAlias(query));
      const direct = list.filter(
        (c) =>
          normalizeText(c.title).includes(qn) ||
          normalizeText(c.style).includes(qn) ||
          c.finalComp.some((u) => normalizeText(u.nameTw).includes(qn) || normalizeText(u.nameEn).includes(qn))
      );
      if (direct.length > 0) list = direct;
    }

    const tftAcademyResults = list.slice(0, limit).map((c) => ({
      title: c.title,
      tier: c.tier,
      style: c.style,
      difficulty: c.difficulty,
      url: c.url,
      metaStats: c.metaStats,
      mainChampion: c.mainChampion,
      carries: c.carries.map((u) => ({
        nameTw: u.nameTw,
        nameEn: u.nameEn,
        cost: u.cost,
        items: u.items.map((i) => `${i.nameTw}(${i.nameEn})`),
      })),
      finalBoard: c.finalComp.map((u) => `${u.nameTw}(${u.nameEn})`),
      earlyBoard: c.earlyComp.map((u) => `${u.nameTw}(${u.nameEn})`),
      augments: c.augments.slice(0, 5).map((a) => `${a.nameTw}(${a.nameEn})`),
      augmentsTip: c.augmentsTip,
      tips: c.tips,
    }));

    // Also include top MetaTFT data comps when browsing general comps or filtering by champion
    let metatftResults = [];
    if (!artifact && !tier) {
      let mList = [...data.comps.metatft];
      if (champion) {
        const champRes = getChampionInfo(champion);
        if (champRes.found) {
          mList = mList.filter((c) => c.units.some((u) => u.apiName === champRes.champion.apiName));
        }
      } else if (query) {
        const qn = normalizeText(expandAlias(query));
        mList = mList.filter(
          (c) =>
            normalizeText(c.titleTw).includes(qn) ||
            normalizeText(c.titleEn).includes(qn) ||
            c.units.some((u) => normalizeText(u.nameTw).includes(qn) || normalizeText(u.nameEn).includes(qn))
        );
      }
      metatftResults = mList.slice(0, 5).map((c) => ({
        titleTw: c.titleTw,
        titleEn: c.titleEn,
        levelling: c.levelling,
        stats: c.stats,
        units: c.units.map((u) => `${u.nameTw}(${u.nameEn})`),
        topBuilds: c.builds.slice(0, 3).map((b) => ({
          unit: `${b.nameTw}(${b.nameEn})`,
          avg: b.avg,
          items: b.items.map((i) => `${i.nameTw}(${i.nameEn})`),
        })),
      }));
    }

    return {
      setId: data.meta.setId,
      tftAcademyCount: tftAcademyResults.length,
      tftAcademy: tftAcademyResults,
      metatft: metatftResults,
    };
  }

  function getCompDetail(rawQuery) {
    const cleaned = cleanCompQuery(rawQuery);
    const qNorm = normalizeText(cleaned || rawQuery);
    if (!qNorm || qNorm.length < 2) {
      return { found: false, setId: data.meta.setId, query: rawQuery, message: `請提供要查詢的陣容名稱（例如「Ashe Lulu」或「Ahri Alune」）。` };
    }

    // Score TFTAcademy guides first
    const scoredGuides = [];
    for (const c of data.comps.tftAcademy) {
      const slugShort = (c.slug || "").replace(/^set-\d+-/i, "");
      const carryNames = c.carries.flatMap((u) => [u.nameTw, u.nameEn]);
      const titleNorm = normalizeText(c.title);
      const directScore = scoreMatch(qNorm, [c.title, slugShort, c.slug]);
      const embeddedTitleScore = titleNorm.length >= 4 && qNorm.includes(titleNorm) ? 85 : 0;
      // Also support multi-token matching like "阿璃 亞盧妮" or "艾希 露璐"
      const tokens = cleaned.split(/\s+/).filter((t) => t.length >= 2);
      let tokenScore = 0;
      if (tokens.length >= 2) {
        const hay = normalizeText([c.title, ...c.finalComp.flatMap((u) => [u.nameTw, u.nameEn])].join(" "));
        const hits = tokens.filter((t) => hay.includes(normalizeText(t))).length;
        if (hits === tokens.length) tokenScore = 88;
        else if (hits > 0) tokenScore = Math.round((hits / tokens.length) * 60);
      }
      const carryScore = carryNames.some((n) => normalizeText(n) === qNorm) ? 50 : 0;
      const best = Math.max(directScore, embeddedTitleScore, tokenScore, carryScore);
      if (best >= 60) {
        scoredGuides.push({ comp: c, score: best });
      }
    }
    scoredGuides.sort((a, b) => b.score - a.score);

    if (scoredGuides.length > 0) {
      const c = scoredGuides[0].comp;
      return {
        found: true,
        source: "TFTAcademy",
        setId: data.meta.setId,
        comp: {
          title: c.title,
          tier: c.tier,
          style: c.style,
          difficulty: c.difficulty,
          url: c.url,
          metaStats: c.metaStats,
          mainChampion: c.mainChampion,
          carries: c.carries,
          finalComp: c.finalComp,
          earlyComp: c.earlyComp,
          augments: c.augments,
          augmentsTip: c.augmentsTip,
          tips: c.tips,
        },
        otherMatches: scoredGuides.slice(1, 4).map((m) => ({ title: m.comp.title, tier: m.comp.tier, style: m.comp.style })),
      };
    }

    // Fall back to MetaTFT comps
    const mtftMatches = searchCollection(
      data.comps.metatft,
      cleaned || rawQuery,
      (c) => [c.titleTw, c.titleEn],
      3
    );
    if (mtftMatches.length > 0 && mtftMatches[0].score >= 65) {
      const mc = mtftMatches[0].item;
      return {
        found: true,
        source: "MetaTFT",
        setId: data.meta.setId,
        comp: {
          title: `${mc.titleTw} (${mc.titleEn})`,
          tier: "Meta",
          style: mc.levelling || "",
          difficulty: mc.difficulty || "",
          url: "https://www.metatft.com/comps",
          metaStats: mc.stats,
          carries: mc.builds,
          finalComp: mc.units.map((u) => ({ ...u, stars: 2, items: [] })),
          earlyComp: [],
          augments: [],
          augmentsTip: "",
          tips: [],
        },
        otherMatches: [],
      };
    }

    return {
      found: false,
      setId: data.meta.setId,
      query: rawQuery,
      message: `在當前賽季 (${data.meta.setId}) 中找不到陣容「${cleaned || rawQuery}」。輸入「陣容」或「B級陣容」可查看完整清單。`,
    };
  }

  function getTraitInfo(query) {
    const matches = searchCollection(
      data.traits,
      query,
      (t) => [t.nameTw, t.nameEn, t.nameCn, t.apiName],
      3
    );
    if (matches.length === 0) {
      return { found: false, setId: data.meta.setId, query, message: `在當前賽季 (${data.meta.setId}) 中找不到羈絆「${query}」。` };
    }
    const t = matches[0].item;
    return {
      found: true,
      setId: data.meta.setId,
      trait: t,
      otherMatches: matches.slice(1).map((m) => ({ nameTw: m.item.nameTw, nameEn: m.item.nameEn })),
    };
  }

  function translateTerm(query) {
    const units = searchCollection(data.units, query, (u) => [u.nameTw, u.nameEn, u.nameCn, u.apiName], 3).map((m) => ({
      type: "角色 (Champion)",
      score: m.score,
      nameTw: m.item.nameTw,
      nameEn: m.item.nameEn,
      nameCn: m.item.nameCn,
      extra: `${m.item.cost} 費｜${m.item.traits.map((t) => `${t.nameTw}/${t.nameEn}`).join("・")}`,
    }));
    const items = searchCollection(data.items, query, (i) => [i.nameTw, i.nameEn, i.nameCn, i.apiName], 3).map((m) => ({
      type: m.item.isArtifact ? "神器 (Artifact)" : `裝備 (${m.item.category})`,
      score: m.score,
      nameTw: m.item.nameTw,
      nameEn: m.item.nameEn,
      nameCn: m.item.nameCn,
      extra: m.item.statLineTw || m.item.descTw.slice(0, 60),
    }));
    const traits = searchCollection(data.traits, query, (t) => [t.nameTw, t.nameEn, t.nameCn, t.apiName], 3).map((m) => ({
      type: "羈絆 (Trait)",
      score: m.score,
      nameTw: m.item.nameTw,
      nameEn: m.item.nameEn,
      nameCn: m.item.nameCn,
      extra: `門檻：${m.item.breakpoints.join("/")}`,
    }));
    const augments = searchCollection(data.augments, query, (a) => [a.nameTw, a.nameEn, a.nameCn, a.apiName], 3).map((m) => ({
      type: "增幅裝置 (Augment)",
      score: m.score,
      nameTw: m.item.nameTw,
      nameEn: m.item.nameEn,
      nameCn: m.item.nameCn,
      extra: m.item.descTw.slice(0, 80),
    }));

    const all = [...units, ...items, ...traits, ...augments]
      .sort((a, b) => b.score - a.score)
      .slice(0, 6);

    return {
      found: all.length > 0,
      setId: data.meta.setId,
      query,
      matches: all,
    };
  }

  /**
   * Scans free-form user text (<2ms) for any mentioned Set 19 champions, items/artifacts,
   * traits, comps, or overview intents so Gemini can answer in 1 single fast call
   * instead of spending an extra round-trip on tool calls.
   */
  function extractRelevantContext(rawText = "") {
    const text = String(rawText);
    const norm = normalizeText(text);
    const ctx = {
      matchedComps: [],
      matchedUnits: [],
      matchedItems: [],
      matchedTraits: [],
      includeTopComps: false,
      includeTopArtifacts: false,
      includeSetOverview: false,
    };

    // 1. Check comp mention
    const compRes = getCompDetail(text);
    if (compRes.found) {
      ctx.matchedComps.push(compRes);
    }

    // 2. Check alias mentions inside the sentence (e.g. "我拿到魚骨頭和羊刀")
    const seenItems = new Set();
    for (const [alias, canonical] of Object.entries(TFT_ALIASES)) {
      if (alias.length >= 2 && norm.includes(normalizeText(alias))) {
        const itRes = getItemOrArtifactInfo(canonical);
        if (itRes.found && !seenItems.has(itRes.item.apiName)) {
          seenItems.add(itRes.item.apiName);
          ctx.matchedItems.push(itRes.item);
        }
      }
    }

    // 3. Scan current-set items & artifacts directly
    for (const it of data.items) {
      if (seenItems.has(it.apiName)) continue;
      if (it.category === "other" || it.category === "component") continue;
      const names = [it.nameTw, it.nameEn, it.nameCn].filter((n) => n && normalizeText(n).length >= 2);
      if (names.some((n) => norm.includes(normalizeText(n)))) {
        seenItems.add(it.apiName);
        ctx.matchedItems.push(it);
        if (ctx.matchedItems.length >= 4) break;
      }
    }

    // 4. Scan current-set champions
    const seenUnits = new Set();
    for (const u of data.units) {
      if (seenUnits.has(u.apiName)) continue;
      const names = [u.nameTw, u.nameEn, u.nameCn].filter((n) => n && normalizeText(n).length >= 2);
      if (names.some((n) => norm.includes(normalizeText(n)))) {
        seenUnits.add(u.apiName);
        const full = getChampionInfo(u.apiName);
        if (full.found) ctx.matchedUnits.push(full.champion);
        if (ctx.matchedUnits.length >= 4) break;
      }
    }

    // 5. Scan current-set traits
    const seenTraits = new Set();
    for (const t of data.traits) {
      if (seenTraits.has(t.apiName)) continue;
      const names = [t.nameTw, t.nameEn, t.nameCn].filter((n) => n && normalizeText(n).length >= 2);
      if (names.some((n) => norm.includes(normalizeText(n)))) {
        seenTraits.add(t.apiName);
        ctx.matchedTraits.push(t);
        if (ctx.matchedTraits.length >= 3) break;
      }
    }

    // 6. Intent flags
    if (/新賽季|這季|本季|認識|介紹.*賽季|4費|5費|四費|五費|羈絆/.test(text)) {
      ctx.includeSetOverview = true;
    }
    if (/陣容|玩什麼|轉哪套|轉什麼|配哪套|推.*陣|meta|上分|推薦.*玩/i.test(text)) {
      ctx.includeTopComps = true;
    }
    if (/神器|artifact/i.test(text) && ctx.matchedItems.length === 0) {
      ctx.includeTopArtifacts = true;
    }

    const hasAny =
      ctx.matchedComps.length > 0 ||
      ctx.matchedUnits.length > 0 ||
      ctx.matchedItems.length > 0 ||
      ctx.matchedTraits.length > 0 ||
      ctx.includeSetOverview ||
      ctx.includeTopComps ||
      ctx.includeTopArtifacts;

    if (!hasAny) return null;

    const payload = { setId: data.meta.setId };
    if (ctx.matchedComps.length) payload.compDetails = ctx.matchedComps;
    if (ctx.matchedUnits.length) payload.champions = ctx.matchedUnits;
    if (ctx.matchedItems.length) payload.itemsOrArtifacts = ctx.matchedItems;
    if (ctx.matchedTraits.length) payload.traits = ctx.matchedTraits;
    if (ctx.includeSetOverview) payload.setOverview = getSetOverview();
    if (ctx.includeTopComps && !ctx.matchedComps.length) {
      payload.topComps = getComps({ limit: 10 }).tftAcademy;
    }
    if (ctx.includeTopArtifacts) payload.topArtifacts = getTopArtifacts(10);

    return { ctx, payload };
  }

  return {
    meta: data.meta,
    getSetOverview,
    getChampionInfo,
    getItemOrArtifactInfo,
    getTopArtifacts,
    getTopItems,
    getComps,
    getCompDetail,
    getTraitInfo,
    translateTerm,
    extractRelevantContext,
  };
}
