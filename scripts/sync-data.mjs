#!/usr/bin/env node
/**
 * Syncs live current-season TFT data from MetaTFT & TFTAcademy into data/tft-data.json.
 * Strictly scopes all units, traits, items, artifacts, augments, and comps to the active set
 * so the bot never hallucinates outdated sets or non-existent units.
 */

import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");
const OUTPUT_PATH = path.join(ROOT_DIR, "data", "tft-data.json");

const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36";

async function fetchJson(url, { optional = false } = {}) {
  try {
    const res = await fetch(url, { headers: { "User-Agent": UA } });
    if (!res.ok) {
      if (optional) return null;
      throw new Error(`HTTP ${res.status} for ${url}`);
    }
    return await res.json();
  } catch (err) {
    if (optional) {
      console.warn(`[warn] Optional fetch failed (${url}): ${err.message}`);
      return null;
    }
    throw err;
  }
}

function formatNumber(n) {
  if (typeof n !== "number" || Number.isNaN(n)) return String(n ?? "");
  const rounded = Math.round(n * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : String(rounded);
}

function formatCurveValue(raw, format) {
  if (typeof raw !== "number") return String(raw ?? "");
  if (format === "percent") return `${formatNumber(raw * 100)}%`;
  if (format === "percentMinusOne") return `${formatNumber((raw - 1) * 100)}%`;
  if (format === "int") return String(Math.round(raw));
  return formatNumber(raw);
}

function getStarSeries(entries, format) {
  if (!Array.isArray(entries) || entries.length === 0) return "";
  // entries are typically [[1, v1], [2, v2], [3, v3], ...]
  const map = new Map();
  for (const pair of entries) {
    if (Array.isArray(pair) && pair.length >= 2) {
      map.set(pair[0], pair[1]);
    }
  }
  const vals = [1, 2, 3].map((s) => map.get(s)).filter((v) => v !== undefined);
  const chosen = vals.length > 0 ? vals : entries.map((e) => (Array.isArray(e) ? e[1] : e));
  const unique = [...new Set(chosen.map((v) => formatCurveValue(v, format)))];
  if (unique.length === 1) return unique[0];
  return chosen.map((v) => formatCurveValue(v, format)).join("/");
}

const STAT_ICON_LABELS_TW = {
  "icon.ad": "物理攻擊",
  "icon.ap": "魔法攻擊",
  "icon.as": "攻擊速度",
  "icon.hp": "生命",
  "icon.health": "生命",
  "icon.armor": "物防",
  "icon.mr": "魔防",
  "icon.mana": "魔力",
  "icon.manaregen": "魔力回復",
  "icon.crit": "暴擊率",
  "icon.critchance": "暴擊率",
  "icon.omnivamp": "全能吸血",
  "icon.dmgamp": "增傷",
  "icon.durability": "減傷",
  "icon.range": "攻擊距離",
};

const STAT_ICON_LABELS_EN = {
  "icon.ad": "AD",
  "icon.ap": "AP",
  "icon.as": "AS",
  "icon.hp": "HP",
  "icon.health": "HP",
  "icon.armor": "Armor",
  "icon.mr": "MR",
  "icon.mana": "Mana",
  "icon.manaregen": "Mana Regen",
  "icon.crit": "Crit",
  "icon.critchance": "Crit",
  "icon.omnivamp": "Omnivamp",
  "icon.dmgamp": "Dmg Amp",
  "icon.durability": "Durability",
  "icon.range": "Range",
};

function cleanRichText(text, entity = {}, lang = "tw") {
  if (!text || typeof text !== "string") return "";
  const curveTable = entity.curveTable || {};
  const curveValues = entity.curveValues || {};
  const attrValues = entity.attributeValues || {};
  const effects = entity.effects || {};
  const iconMap = lang === "en" ? STAT_ICON_LABELS_EN : STAT_ICON_LABELS_TW;

  let out = text;

  // Resolve <TFTCurveTable row="..." format="..." icon="..." type="..."/>
  out = out.replace(/<TFTCurveTable\b([^>]*?)\/?>/gi, (_, attrs) => {
    const row = attrs.match(/row="([^"]+)"/i)?.[1];
    const format = attrs.match(/format="([^"]+)"/i)?.[1];
    const icon = attrs.match(/icon="([^"]+)"/i)?.[1]?.toLowerCase();
    const type = attrs.match(/type="([^"]+)"/i)?.[1]?.toLowerCase();
    const entries = (row && (curveValues[row] || curveTable[row])) || null;
    let val = entries ? getStarSeries(entries, format) : "";
    if (!val && row && effects[row] !== undefined) {
      val = formatCurveValue(effects[row], format);
    }
    const label = icon ? iconMap[icon] || "" : "";
    if (type === "stat" && val) {
      const prefix = val.startsWith("-") ? "" : "+";
      return label ? `${prefix}${val} ${label}` : `${prefix}${val}`;
    }
    if (val) return label ? `${val} ${label}` : val;
    return "";
  });

  // Resolve <TFTAttribute ... attributeID="..."/>
  out = out.replace(/<TFTAttribute\b([^>]*?)\/?>/gi, (_, attrs) => {
    const attrId = attrs.match(/attributeID="([^"]+)"/i)?.[1];
    const vals = attrId ? attrValues[attrId] : null;
    if (Array.isArray(vals) && vals.length > 0) {
      const s123 = vals.slice(0, 3);
      const unique = [...new Set(s123.map((v) => formatNumber(v)))];
      return unique.length === 1 ? unique[0] : s123.map((v) => formatNumber(v)).join("/");
    }
    return "";
  });

  // Resolve @Var@ placeholders from effects
  out = out.replace(/@([A-Za-z0-9_.*+-]+)@/g, (_, expr) => {
    const [key, mult] = expr.split("*");
    if (effects[key] !== undefined) {
      const n = Number(effects[key]) * (mult ? Number(mult) : 1);
      return Number.isNaN(n) ? String(effects[key]) : formatNumber(n);
    }
    return "";
  });

  // Replace <br> with newline and strip remaining XML/HTML tags
  out = out.replace(/<br\s*\/?>/gi, "\n");
  out = out.replace(/<\/?[^>]+>/g, "");
  out = out.replace(/\r\n/g, "\n").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  return out;
}

function calcPlacesStats(places) {
  if (!Array.isArray(places) || places.length < 8) return null;
  const p8 = places.slice(0, 8).map(Number);
  const count = p8.reduce((a, b) => a + b, 0);
  if (count <= 0) return null;
  const weighted = p8.reduce((acc, c, idx) => acc + c * (idx + 1), 0);
  const top4 = p8.slice(0, 4).reduce((a, b) => a + b, 0);
  const wins = p8[0];
  return {
    count,
    avg: Math.round((weighted / count) * 100) / 100,
    top4Rate: Math.round((top4 / count) * 1000) / 10,
    winRate: Math.round((wins / count) * 1000) / 10,
  };
}

function classifyItem(item) {
  const api = (item.apiName || "").toLowerCase();
  const tags = (item.tags || []).map((t) => String(t).toLowerCase());
  const all = `${api} ${tags.join(" ")}`;
  if (tags.includes("artifact") || all.includes("artifact") || all.includes("ornn")) {
    return "artifact";
  }
  if (tags.includes("radiant") || all.includes("radiant")) return "radiant";
  if (tags.includes("emblem") || all.includes("emblem")) return "emblem";
  if (tags.includes("support") || all.includes("support")) return "support";
  if (Array.isArray(item.composition) && item.composition.length === 2) return "craftable";
  if (tags.includes("component") || (Array.isArray(item.composition) && item.composition.length === 0 && !item.unique && tags.some((t) => t.includes("component")))) {
    return "component";
  }
  return "other";
}

function inferRoleArchetype(unit) {
  const roleStr = `${unit.role || ""} ${(unit.roleTags || []).join(" ")}`.toLowerCase();
  const range = unit.stats?.range || 1;
  const isTank = roleStr.includes("tank");
  const isMarksman = roleStr.includes("marksman");
  const isFighter = !isTank && roleStr.includes("fighter");
  const isAssassin = !isTank && roleStr.includes("assassin");
  const isCaster = !isTank && roleStr.includes("caster");
  const isAD = !isTank && (roleStr.includes("attack") || roleStr.includes("hybrid"));
  const isAP = !isTank && (roleStr.includes("magic") || roleStr.includes("hybrid"));
  return {
    isAP,
    isAD,
    isTank,
    isMarksman,
    isFighter,
    isAssassin,
    isCaster,
    isRanged: range >= 3,
    isMelee: range <= 2,
    isCarry: unit.cost >= 3 && !isTank,
  };
}

// Heuristic synergy scoring when per-unit artifact telemetry is unavailable,
// combined with real MetaTFT stats & comp appearances whenever available.
function scoreArtifactSynergy(artifact, unit) {
  const arch = inferRoleArchetype(unit);
  const desc = `${artifact.statLineEn || ""} ${artifact.descEn || ""}`.toLowerCase();
  const name = (artifact.nameEn || "").toLowerCase();
  let score = 0;

  // Range / AD / AS artifacts (Fishbones, Sniper's Focus, Rapid Firecannon, etc.)
  if (name.includes("fishbones") || name.includes("rapid fire") || name.includes("flickerblade") || name.includes("gambler")) {
    if (arch.isTank) return 0;
    if (arch.isMarksman) score += 5;
    else if (arch.isAD && (arch.isFighter || arch.isAssassin)) score += 4;
    else if (arch.isAD) score += 3;
    if ((unit.stats?.attackSpeed || 0) >= 0.8) score += 1.5;
  } else if (name.includes("sniper")) {
    if (arch.isTank) return 0;
    if (arch.isMarksman || (arch.isRanged && (arch.isAD || arch.isCaster))) score += 5;
  } else if (name.includes("collector")) {
    if (arch.isTank) return 0;
    if (arch.isMarksman || (arch.isAD && arch.isCaster)) score += 5;
    else if (arch.isAD) score += 3.5;
  } else if (name.includes("wit's")) {
    if (arch.isTank) return 0;
    if (arch.isFighter || arch.isMarksman || arch.isAssassin) score += 4;
    if ((unit.stats?.attackSpeed || 0) >= 0.8) score += 1.5;
  } else if (name.includes("death's defiance") || name.includes("prowler") || name.includes("silvermere") || name.includes("mittens") || name.includes("spectral cutlass") || name.includes("titanic")) {
    if (arch.isFighter || arch.isAssassin) score += 5;
    else if (arch.isMelee && arch.isAD) score += 3.5;
    else if (arch.isTank && name.includes("titanic")) score += 3;
  } else if (name.includes("lich") || name.includes("luden") || name.includes("zhonya") || name.includes("blighting") || name.includes("manazane") || name.includes("dawncore") || name.includes("seekers") || name.includes("void gauntlet")) {
    if (arch.isTank) return 0;
    if (arch.isAP && arch.isCaster) score += 5;
    else if (arch.isAP) score += 3.5;
    if ((unit.stats?.mana || 999) <= 50 && (name.includes("lich") || name.includes("dawncore") || name.includes("blighting"))) score += 2;
  } else if (name.includes("aegis") || name.includes("mogul") || name.includes("hullcrusher") || name.includes("forbidden") || name.includes("innervating") || name.includes("unending") || name.includes("lightshield") || name.includes("talisman") || name.includes("indomitable") || name.includes("eternal pact")) {
    if (arch.isTank) score += 5;
    else if (arch.isFighter && (name.includes("talisman") || name.includes("hullcrusher") || name.includes("innervating"))) score += 3.5;
  } else {
    // Generic fallback from statLine / desc
    if (desc.includes("ability power") || desc.includes("mana")) {
      if (arch.isAP) score += 4;
    }
    if (desc.includes("attack damage") || desc.includes("attack speed") || desc.includes("crit")) {
      if (arch.isAD) score += 4;
    }
    if (desc.includes("armor") || desc.includes("magic resist") || desc.includes("health") || desc.includes("shield")) {
      if (arch.isTank) score += 4;
    }
  }

  if (score <= 0) return 0;
  // Prefer realistic 3/4/5-cost carries & tanks over 1-costs or rare 7-cost unlockables
  if (unit.cost === 4) score += 2;
  else if (unit.cost === 5) score += 1.8;
  else if (unit.cost === 3) score += 1.2;
  else if (unit.cost >= 6) score += 0.3;
  return score;
}

async function main() {
  console.log("[sync] Step 1: Detecting active TFT set from MetaTFT...");
  const compsDataRaw = await fetchJson("https://api-hc.metatft.com/tft-comps-api/comps_data");
  const compsPayload = compsDataRaw?.results?.data;
  if (!compsPayload?.tft_set) {
    throw new Error("Could not detect active tft_set from MetaTFT comps_data");
  }
  const activeSet = compsPayload.tft_set; // e.g. "TFTSet19"
  const setNumberMatch = activeSet.match(/(\d+)/);
  const setNumber = setNumberMatch ? Number(setNumberMatch[1]) : null;
  console.log(`[sync] Active set detected: ${activeSet} (Set ${setNumber})`);

  console.log("[sync] Step 2: Fetching MetaTFT trilingual lookups + stats + TFTAcademy guides...");
  const [
    lookupEn,
    lookupTw,
    lookupCn,
    compsStatsRaw,
    unitItemsRaw,
    itemStatsRaw,
    tftAcademyRaw,
  ] = await Promise.all([
    fetchJson(`https://data.metatft.com/lookups/${activeSet}_latest_en_us.json`),
    fetchJson(`https://data.metatft.com/lookups/${activeSet}_latest_zh_tw.json`),
    fetchJson(`https://data.metatft.com/lookups/${activeSet}_latest_zh_cn.json`, { optional: true }),
    fetchJson("https://api-hc.metatft.com/tft-comps-api/comps_stats", { optional: true }),
    fetchJson("https://api-hc.metatft.com/tft-comps-api/unit_items_processed", { optional: true }),
    fetchJson("https://api-hc.metatft.com/tft-stat-api/items", { optional: true }),
    fetchJson("https://tftacademy.com/api/tierlist/comps", { optional: true }),
  ]);

  // Index lookups by apiName
  const indexByApi = (arr = []) => {
    const m = new Map();
    for (const x of arr) {
      if (x?.apiName) m.set(x.apiName, x);
    }
    return m;
  };

  const unitsEnMap = indexByApi(lookupEn.units);
  const unitsTwMap = indexByApi(lookupTw.units);
  const unitsCnMap = indexByApi(lookupCn?.units || []);

  const traitsEnMap = indexByApi(lookupEn.traits);
  const traitsTwMap = indexByApi(lookupTw.traits);
  const traitsCnMap = indexByApi(lookupCn?.traits || []);

  const itemsEnMap = indexByApi(lookupEn.items);
  const itemsTwMap = indexByApi(lookupTw.items);
  const itemsCnMap = indexByApi(lookupCn?.items || []);

  const augsEnMap = indexByApi(lookupEn.augments);
  const augsTwMap = indexByApi(lookupTw.augments);
  const augsCnMap = indexByApi(lookupCn?.augments || []);

  // Build canonical unit ID resolver (maps apiName, characterName, and assetNames -> canonical apiName)
  const unitAliasToApi = new Map();
  const unitItemsStats = unitItemsRaw?.units || {};
  const playableUnits = [];

  for (const [apiName, uEn] of unitsEnMap.entries()) {
    const uTw = unitsTwMap.get(apiName) || uEn;
    const uCn = unitsCnMap.get(apiName) || uTw;
    const cost = uEn.cost;
    const hasTraits = Array.isArray(uEn.traits) && uEn.traits.length > 0;
    const isPlayable = typeof cost === "number" && cost >= 1 && cost <= 7 && hasTraits;
    if (!isPlayable) continue;

    unitAliasToApi.set(apiName, apiName);
    if (uEn.characterName) unitAliasToApi.set(uEn.characterName, apiName);
    for (const asset of uEn.assetNames || []) {
      unitAliasToApi.set(asset, apiName);
    }

    // Match MetaTFT unit_items_processed entry (ignore tiny sample outliers like count < 100)
    const candidates = [unitItemsStats[apiName], ...(uEn.assetNames || []).map((a) => unitItemsStats[a])]
      .filter((x) => x && (x.count || 0) >= 100)
      .sort((a, b) => (b.count || 0) - (a.count || 0));
    const metaUnit = candidates[0] || null;

    const traitApiNames = uEn.traitApiNames || [];
    const traitsPaired = traitApiNames.map((tApi, idx) => {
      const tEn = traitsEnMap.get(tApi);
      const tTw = traitsTwMap.get(tApi);
      return {
        apiName: tApi,
        nameEn: tEn?.name || uEn.traits?.[idx] || tApi,
        nameTw: tTw?.name || uTw.traits?.[idx] || tEn?.name || tApi,
      };
    });

    playableUnits.push({
      apiName,
      assetName: uEn.assetNames?.[0] || apiName,
      nameTw: uTw.name || uEn.name,
      nameEn: uEn.name,
      nameCn: uCn.name || uTw.name || uEn.name,
      cost,
      traits: traitsPaired,
      role: uEn.role || "",
      roleTags: uEn.roleTags || [],
      stats: {
        hp: uEn.stats?.hp ?? null,
        mana: uEn.stats?.mana ?? null,
        initialMana: uEn.stats?.initialMana ?? null,
        range: uEn.stats?.range ?? null,
        ad: uEn.stats?.damage ?? null,
        as: uEn.stats?.attackSpeed ?? null,
        armor: uEn.stats?.armor ?? null,
        mr: uEn.stats?.magicResist ?? null,
      },
      ability: {
        nameTw: uTw.ability?.name || uEn.ability?.name || "",
        nameEn: uEn.ability?.name || "",
        descTw: cleanRichText(uTw.ability?.desc || "", uTw, "tw"),
        descEn: cleanRichText(uEn.ability?.desc || "", uEn, "en"),
      },
      metaStats: metaUnit
        ? {
            avg: Math.round((metaUnit.avg || 0) * 100) / 100,
            pickRate: Math.round((metaUnit.pick || 0) * 1000) / 10,
            count: metaUnit.count || 0,
            topItems: (metaUnit.items || []).map((i) => i.itemName).filter(Boolean).slice(0, 10),
          }
        : null,
      comps: [],
    });
  }

  playableUnits.sort((a, b) => a.cost - b.cost || a.nameEn.localeCompare(b.nameEn));
  const unitByApi = new Map(playableUnits.map((u) => [u.apiName, u]));

  // Build traits list
  const traits = [];
  for (const [apiName, tEn] of traitsEnMap.entries()) {
    const tTw = traitsTwMap.get(apiName) || tEn;
    const tCn = traitsCnMap.get(apiName) || tTw;
    const members = playableUnits
      .filter((u) => u.traits.some((t) => t.apiName === apiName))
      .map((u) => ({ apiName: u.apiName, nameTw: u.nameTw, nameEn: u.nameEn, cost: u.cost }));
    if (members.length === 0) continue;
    traits.push({
      apiName,
      nameTw: tTw.name || tEn.name,
      nameEn: tEn.name,
      nameCn: tCn.name || tTw.name || tEn.name,
      type: tEn.type || "",
      descTw: cleanRichText(tTw.desc || "", tTw, "tw"),
      descEn: cleanRichText(tEn.desc || "", tEn, "en"),
      breakpoints: (tEn.effects || []).map((e) => e.minUnits).filter((n) => typeof n === "number"),
      units: members,
    });
  }
  traits.sort((a, b) => b.units.length - a.units.length || a.nameEn.localeCompare(b.nameEn));

  // Build item stats map from MetaTFT tft-stat-api/items (only keeping items present in active set lookup!)
  const itemStatsMap = new Map();
  for (const row of itemStatsRaw?.results || []) {
    if (row?.itemName && itemsEnMap.has(row.itemName)) {
      const s = calcPlacesStats(row.places);
      if (s) itemStatsMap.set(row.itemName, s);
    }
  }

  // Build items list (including all Artifacts, craftables, emblems, radiant, support, components)
  const items = [];
  const itemByApi = new Map();
  for (const [apiName, iEn] of itemsEnMap.entries()) {
    const iTw = itemsTwMap.get(apiName) || iEn;
    const iCn = itemsCnMap.get(apiName) || iTw;
    if (!iEn.name) continue;
    const category = classifyItem(iEn);
    const statLineTw = cleanRichText(iTw.statLine || "", iTw, "tw");
    const statLineEn = cleanRichText(iEn.statLine || "", iEn, "en");
    const descTw = cleanRichText(iTw.desc || "", iTw, "tw");
    const descEn = cleanRichText(iEn.desc || "", iEn, "en");
    const entry = {
      apiName,
      nameTw: iTw.name || iEn.name,
      nameEn: iEn.name,
      nameCn: iCn.name || iTw.name || iEn.name,
      category,
      isArtifact: category === "artifact",
      unique: Boolean(iEn.unique),
      composition: iEn.composition || [],
      statLineTw,
      statLineEn,
      descTw,
      descEn,
      metaStats: itemStatsMap.get(apiName) || null,
      bestHolders: [],
      recommendedComps: [],
    };
    items.push(entry);
    itemByApi.set(apiName, entry);
  }

  // Build augments list
  const augments = [];
  for (const [apiName, aEn] of augsEnMap.entries()) {
    const aTw = augsTwMap.get(apiName) || aEn;
    const aCn = augsCnMap.get(apiName) || aTw;
    if (!aEn.name) continue;
    augments.push({
      apiName,
      nameTw: aTw.name || aEn.name,
      nameEn: aEn.name,
      nameCn: aCn.name || aTw.name || aEn.name,
      descTw: cleanRichText(aTw.desc || "", aTw, "tw"),
      descEn: cleanRichText(aEn.desc || "", aEn, "en"),
    });
  }

  // Helper to resolve any unit or item apiName to bilingual info
  const resolveUnit = (rawId) => {
    const canonical = unitAliasToApi.get(rawId);
    const u = canonical ? unitByApi.get(canonical) : null;
    if (u) return { apiName: u.apiName, nameTw: u.nameTw, nameEn: u.nameEn, cost: u.cost };
    return { apiName: rawId, nameTw: rawId, nameEn: rawId, cost: null };
  };
  const resolveItem = (rawId) => {
    const it = itemByApi.get(rawId);
    if (it) return { apiName: it.apiName, nameTw: it.nameTw, nameEn: it.nameEn, category: it.category };
    return { apiName: rawId, nameTw: rawId, nameEn: rawId, category: "other" };
  };

  // Parse TFTAcademy guides (strictly filter to current setNumber!)
  const tftAcademyGuides = [];
  const rawGuides = (tftAcademyRaw?.guides || []).filter((g) => {
    if (setNumber && g.set && Number(g.set) !== setNumber) return false;
    return g.isPublic !== false;
  });

  const tierOrder = { S: 0, A: 1, B: 2, C: 3, D: 4 };
  rawGuides.sort(
    (a, b) =>
      (tierOrder[a.tier] ?? 9) - (tierOrder[b.tier] ?? 9) ||
      (a.displayIndex ?? 999) - (b.displayIndex ?? 999)
  );

  for (const g of rawGuides) {
    const seenFinal = new Set();
    const finalUnits = [];
    for (const slot of g.finalComp || []) {
      const u = resolveUnit(slot.apiName);
      if (seenFinal.has(u.apiName)) continue;
      seenFinal.add(u.apiName);
      finalUnits.push({
        ...u,
        stars: slot.stars || 2,
        items: (slot.items || []).map(resolveItem),
      });
    }
    const seenEarly = new Set();
    const earlyUnits = [];
    for (const slot of g.earlyComp || []) {
      const u = resolveUnit(slot.apiName);
      if (seenEarly.has(u.apiName)) continue;
      seenEarly.add(u.apiName);
      earlyUnits.push({
        ...u,
        stars: slot.stars || 2,
        items: (slot.items || []).map(resolveItem),
      });
    }
    const mainChamp = g.mainChampion?.apiName ? resolveUnit(g.mainChampion.apiName) : finalUnits[0] || null;
    const carries = finalUnits.filter((u) => u.items.length > 0);
    const recAugments = (g.augments || [])
      .filter((a) => !a.disabled && a.apiName)
      .slice(0, 8)
      .map((a) => {
        const aEn = augsEnMap.get(a.apiName);
        const aTw = augsTwMap.get(a.apiName);
        return {
          apiName: a.apiName,
          nameTw: aTw?.name || aEn?.name || a.apiName,
          nameEn: aEn?.name || a.apiName,
        };
      });

    // Build a clean TW display title combining main carries/title
    const compEntry = {
      id: `tfta_${g.compSlug || g.id}`,
      source: "TFTAcademy",
      slug: g.compSlug || "",
      url: g.compSlug ? `https://tftacademy.com/tierlist/comps/${g.compSlug}` : "https://tftacademy.com/tierlist/comps",
      title: g.title || g.metaTitle || "",
      tier: g.tier || "B",
      style: g.style || "",
      difficulty: g.difficulty || "",
      mainChampion: mainChamp,
      carries,
      finalComp: finalUnits,
      earlyComp: earlyUnits,
      augments: recAugments,
      augmentsTip: g.augmentsTip || "",
      tips: (g.tips || []).map((t) => ({ stage: t.stage || "", tip: t.tip || "" })),
      metaStats: null,
    };
    tftAcademyGuides.push(compEntry);
  }

  // Parse MetaTFT data comps & cluster stats
  const clusterStatsMap = new Map();
  for (const r of compsStatsRaw?.results || []) {
    if (r?.cluster) {
      const s = calcPlacesStats(r.places);
      if (s) clusterStatsMap.set(String(r.cluster), s);
    }
  }

  const metatftComps = [];
  const clusters = compsPayload.cluster_details || {};
  // Also track per-unit item builds from MetaTFT comps!
  const itemHolderVotes = new Map(); // itemApi -> Map(unitApi -> {count, bestAvg, comps: Set})

  const recordItemHolder = (itemApi, unitApi, avg, count, compTitle) => {
    if (!itemByApi.has(itemApi) || !unitByApi.has(unitApi)) return;
    if (!itemHolderVotes.has(itemApi)) itemHolderVotes.set(itemApi, new Map());
    const uMap = itemHolderVotes.get(itemApi);
    const prev = uMap.get(unitApi) || { score: 0, count: 0, bestAvg: 9, comps: new Set() };
    prev.count += count || 1;
    prev.score += (count || 100) * Math.max(0.5, 5.5 - (avg || 4.5));
    if (avg && avg < prev.bestAvg) prev.bestAvg = avg;
    if (compTitle) prev.comps.add(compTitle);
    uMap.set(unitApi, prev);
  };

  for (const [clusterId, c] of Object.entries(clusters)) {
    const stats = clusterStatsMap.get(String(clusterId)) || (c.overall ? { avg: Math.round(c.overall.avg * 100) / 100, count: c.overall.count, top4Rate: null, winRate: null } : null);
    if (!stats || stats.count < 500) continue;

    const unitIds = (c.units_string || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const unitsResolved = unitIds.map(resolveUnit);

    const nameParts = (c.name || []).map((p) => {
      if (p.type === "trait") {
        const tTw = traitsTwMap.get(p.name);
        const tEn = traitsEnMap.get(p.name);
        return { tw: tTw?.name || tEn?.name || p.name, en: tEn?.name || p.name };
      }
      const u = resolveUnit(p.name);
      return { tw: u.nameTw, en: u.nameEn };
    });

    const titleEn = nameParts.map((p) => p.en).join(" ") || c.name_string || `Cluster ${clusterId}`;
    const titleTw = nameParts.map((p) => p.tw).join(" ") || titleEn;

    // Extract carries & builds from cluster
    const builds = (c.builds || []).slice(0, 6).map((b) => {
      const u = resolveUnit(b.unit);
      const bItems = (b.buildName || []).map(resolveItem);
      for (const bi of bItems) {
        recordItemHolder(bi.apiName, u.apiName, b.avg || stats.avg, b.count || 100, titleTw);
      }
      return {
        ...u,
        avg: b.avg ? Math.round(b.avg * 100) / 100 : null,
        count: b.count || 0,
        items: bItems,
      };
    });

    // Also record build_items / top_items if present
    for (const ti of c.top_items || []) {
      const itemApi = ti.itemName || ti.item;
      const unitApi = unitAliasToApi.get(ti.unit);
      if (itemApi && unitApi) {
        recordItemHolder(itemApi, unitApi, ti.avg || stats.avg, ti.count || 100, titleTw);
      }
    }

    metatftComps.push({
      id: `mtft_${clusterId}`,
      source: "MetaTFT",
      titleTw,
      titleEn,
      levelling: c.levelling || "",
      difficulty: c.difficulty || "",
      stats,
      units: unitsResolved,
      stars: (c.stars || []).map(resolveUnit),
      builds,
    });
  }

  metatftComps.sort((a, b) => (a.stats?.avg ?? 9) - (b.stats?.avg ?? 9));

  // Cross-link TFTAcademy comps with MetaTFT stats (when overlap >= 5 units) & attach comps to units
  for (const guide of tftAcademyGuides) {
    const gUnitSet = new Set(guide.finalComp.map((u) => u.apiName));
    let bestMatch = null;
    let bestOverlap = 0;
    for (const mc of metatftComps) {
      const overlap = mc.units.filter((u) => gUnitSet.has(u.apiName)).length;
      if (overlap > bestOverlap) {
        bestOverlap = overlap;
        bestMatch = mc;
      }
    }
    if (bestMatch && bestOverlap >= 4) {
      guide.metaStats = bestMatch.stats;
    }

    // Link units to TFTAcademy guides & record carry items
    for (const slot of guide.finalComp) {
      const u = unitByApi.get(slot.apiName);
      if (!u) continue;
      if (!u.comps.some((x) => x.id === guide.id)) {
        u.comps.push({
          id: guide.id,
          title: guide.title,
          tier: guide.tier,
          style: guide.style,
          isCarry: slot.items.length > 0 || guide.mainChampion?.apiName === u.apiName,
          items: slot.items.map((i) => ({ apiName: i.apiName, nameTw: i.nameTw, nameEn: i.nameEn })),
        });
      }
      for (const it of slot.items) {
        recordItemHolder(it.apiName, u.apiName, guide.metaStats?.avg || 4.1, 500, `${guide.title} (${guide.tier})`);
      }
    }
  }

  // Also record unit_items_processed into itemHolderVotes!
  for (const u of playableUnits) {
    const topItems = u.metaStats?.topItems || [];
    topItems.forEach((itemApi, idx) => {
      const weight = Math.max(100, 1000 - idx * 100);
      recordItemHolder(itemApi, u.apiName, u.metaStats?.avg || 4.3, weight, null);
    });
  }

  // Populate bestHolders & recommendedComps for every item (especially Artifacts!)
  for (const item of items) {
    const votes = itemHolderVotes.get(item.apiName);
    let holders = [];
    if (votes && votes.size > 0) {
      holders = [...votes.entries()]
        .map(([unitApi, v]) => {
          const u = unitByApi.get(unitApi);
          return {
            apiName: unitApi,
            nameTw: u.nameTw,
            nameEn: u.nameEn,
            cost: u.cost,
            avg: v.bestAvg < 9 ? Math.round(v.bestAvg * 100) / 100 : u.metaStats?.avg ?? null,
            score: v.score,
            source: "data",
          };
        })
        .sort((a, b) => b.score - a.score)
        .slice(0, 6);
    }

    // For Artifacts (which often have smaller sample sizes and may not appear in top 10 craftable items),
    // supplement with role/stat/kit synergy across current-set carries & tanks!
    if (item.isArtifact && holders.length < 5) {
      const existing = new Set(holders.map((h) => h.apiName));
      const candidates = playableUnits
        .filter((u) => !existing.has(u.apiName) && u.cost <= 5)
        .map((u) => {
          const syn = scoreArtifactSynergy(item, u);
          if (syn <= 0) return { score: 0 };
          const metaBonus = u.metaStats?.avg ? Math.max(0, 4.7 - u.metaStats.avg) * 1.2 : 0;
          const compBonus = u.comps.some((c) => c.tier === "S" && c.isCarry) ? 1.8 : u.comps.some((c) => c.isCarry) ? 1.0 : 0;
          return {
            apiName: u.apiName,
            nameTw: u.nameTw,
            nameEn: u.nameEn,
            cost: u.cost,
            avg: u.metaStats?.avg ?? null,
            score: Math.round((syn + metaBonus + compBonus) * 100) / 100,
            source: "synergy",
          };
        })
        .filter((c) => c.score >= 5.0)
        .sort((a, b) => b.score - a.score)
        .slice(0, 6 - holders.length);
      holders = [...holders, ...candidates];
    }

    item.bestHolders = holders.map(({ score, ...rest }) => rest);

    // Derive recommendedComps from bestHolders' TFTAcademy comps!
    const compMap = new Map();
    for (const h of item.bestHolders.slice(0, 5)) {
      const u = unitByApi.get(h.apiName);
      if (!u) continue;
      for (const c of u.comps) {
        if (!compMap.has(c.id)) {
          compMap.set(c.id, {
            id: c.id,
            title: c.title,
            tier: c.tier,
            style: c.style,
            holderTw: u.nameTw,
            holderEn: u.nameEn,
          });
        }
      }
    }
    item.recommendedComps = [...compMap.values()]
      .sort((a, b) => (tierOrder[a.tier] ?? 9) - (tierOrder[b.tier] ?? 9))
      .slice(0, 5);
  }

  // Extract patch info from TFTAcademy or metadata
  const latestGuideDate = rawGuides.map((g) => g.updated).filter(Boolean).sort().pop() || null;

  const output = {
    meta: {
      setId: activeSet,
      setNumber,
      syncedAt: new Date().toISOString(),
      latestGuideUpdated: latestGuideDate,
      counts: {
        units: playableUnits.length,
        traits: traits.length,
        items: items.length,
        artifacts: items.filter((i) => i.isArtifact).length,
        augments: augments.length,
        tftAcademyComps: tftAcademyGuides.length,
        metatftComps: metatftComps.length,
      },
      sources: [
        `MetaTFT Lookups (${activeSet} en_us / zh_tw / zh_cn)`,
        "MetaTFT Comps & Unit Stats API",
        "TFTAcademy Tier List API",
      ],
    },
    units: playableUnits,
    traits,
    items,
    augments,
    comps: {
      tftAcademy: tftAcademyGuides,
      metatft: metatftComps.slice(0, 35),
    },
  };

  await fs.mkdir(path.dirname(OUTPUT_PATH), { recursive: true });
  await fs.writeFile(OUTPUT_PATH, JSON.stringify(output), "utf8");
  const stat = await fs.stat(OUTPUT_PATH);
  console.log(
    `[sync] Done! Wrote ${OUTPUT_PATH} (${(stat.size / 1024).toFixed(1)} KB)`
  );
  console.log("[sync] Summary:", JSON.stringify(output.meta.counts));
}

main().catch((err) => {
  console.error("[sync] Fatal error:", err);
  process.exit(1);
});
