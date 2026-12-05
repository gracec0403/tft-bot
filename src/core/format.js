/**
 * Clean Traditional Chinese (with English terms) text formatters
 * used by CLI, LINE fallback text, and Discord responses.
 */

export function formatHelp(meta) {
  return [
    `♟️ TFT 戰棋助手（當前賽季：Set ${meta.setNumber} / ${meta.setId}）`,
    `資料來源：MetaTFT + TFTAcademy（只含當季資料，絕不過時）`,
    "",
    "⚡ 速查指令（秒回、不用等）：",
    "• 陣容 / S / A / B / C → 當季各階級強勢陣容清單",
    "• 直接貼上陣容名稱（如「Ashe Lulu」「Ahri Alune」）→ 完整成型陣容、前期過渡與出裝",
    "• 神器排行 → 最強神器與推薦攜帶者",
    "• 裝備排行 → 最強合成裝備統計",
    "• 新賽季 → 本季羈絆、4/5費主C與入門導覽",
    "• 翻譯 <中或英文> → 精準台服/陸服/英文雙向翻譯",
    "• 查 <角色/神器/羈絆> → 技能、最佳裝備、對應陣容",
    "",
    "💬 或直接自然語言問我：",
    "• 「拿到惡鯊火箭可以玩什麼陣容？」",
    "• 「阿璃這季技能是什麼？出什麼裝備最強？」",
    "• 「Fishbones 給誰最好？」",
    "• 「帶我認識這季的 4 費法師和強勢陣容」",
  ].join("\n");
}

export function formatSetOverview(ov) {
  const lines = [
    `🆕 TFT Set ${ov.meta.setNumber} (${ov.meta.setId}) 新賽季速覽`,
    `收錄：${ov.meta.counts.units} 角色｜${ov.meta.counts.traits} 羈絆｜${ov.meta.counts.artifacts} 神器｜${ov.meta.counts.tftAcademyComps} 套攻略陣容`,
    "",
    "🏆 當季 S 級陣容（TFTAcademy）：",
  ];
  for (const c of ov.sTierComps.slice(0, 6)) {
    const avgStr = c.avg ? `｜均名 ${c.avg}` : "";
    lines.push(`• [S] ${c.title}（${c.style || "Meta"}${avgStr}）`);
  }
  lines.push("", "✨ 熱門 4 費核心（依均名排序）：");
  for (const u of ov.fourCosts.slice(0, 8)) {
    const avgStr = u.avg ? ` 均名 ${u.avg}` : "";
    lines.push(`• ${u.nameTw} (${u.nameEn}) — ${u.traits.join(" / ")}${avgStr}`);
  }
  lines.push("", "🔮 當季最強神器 Top 5（MetaTFT）：");
  for (const a of ov.topArtifacts.slice(0, 5)) {
    lines.push(`• ${a.nameTw} (${a.nameEn}) — 均名 ${a.avg ?? "-"} / 前四 ${a.top4Rate ?? "-"}%`);
  }
  lines.push("", "💡 想知道某個角色、神器或羈絆細節，直接打名字或用問的就行！");
  return lines.join("\n");
}

export function formatCompsList(res, heading = "🏆 當季強勢陣容（TFTAcademy + MetaTFT）") {
  if (!res.tftAcademy.length && !res.metatft.length) {
    return `在當前賽季 (${res.setId}) 中找不到符合條件的陣容。`;
  }
  const lines = [`${heading}｜${res.setId}`, ""];
  for (const c of res.tftAcademy.slice(0, 10)) {
    const stats = c.metaStats
      ? `｜均名 ${c.metaStats.avg} / 前四 ${c.metaStats.top4Rate}%`
      : "";
    lines.push(`【${c.tier}】${c.title}（${c.style || "Meta"}${stats}）`);
    if (c.carries.length > 0) {
      const carryText = c.carries
        .slice(0, 2)
        .map((u) => `${u.nameTw}: ${u.items.map((x) => x.split("(")[0]).join(" / ")}`)
        .join("；");
      lines.push(`   主C裝備：${carryText}`);
    }
  }
  lines.push("", "💡 直接輸入陣容名稱（例如「Ahri Alune」或「Ashe Lulu」）即可查看完整角色與過渡攻略！");
  return lines.join("\n");
}

export function formatCompDetail(res) {
  if (!res.found) return res.message;
  const c = res.comp;
  const stats = c.metaStats
    ? `MetaTFT 數據：均名 ${c.metaStats.avg}｜前四 ${c.metaStats.top4Rate ?? "-"}%｜吃雞 ${c.metaStats.winRate ?? "-"}%`
    : null;

  const lines = [
    `♟️ 【${c.tier}】${c.title}（${c.style || "Meta"}${c.difficulty ? ` · ${c.difficulty}` : ""}）`,
    `來源：${res.source}｜賽季：${res.setId}`,
    stats,
  ].filter(Boolean);

  if (c.finalComp?.length > 0) {
    lines.push("", `🏁 最終成型陣容（${c.finalComp.length} 隻）：`);
    const unitChips = c.finalComp.map((u) => {
      const star = u.stars && u.stars >= 3 ? "★★★" : "";
      const cost = u.cost ? `${u.cost}費` : "";
      return `${u.nameTw}${star} (${u.nameEn}${cost ? `, ${cost}` : ""})`;
    });
    lines.push(unitChips.join("、"));
  }

  if (c.carries?.length > 0) {
    lines.push("", "🛡️ 核心主C與推薦裝備：");
    for (const u of c.carries) {
      const itemsText = (u.items || [])
        .map((i) => `${i.nameTw} (${i.nameEn})`)
        .join(" / ");
      if (itemsText) {
        lines.push(`• ${u.nameTw} (${u.nameEn})：${itemsText}`);
      }
    }
  }

  if (c.earlyComp?.length > 0) {
    lines.push("", "🌱 前期過渡陣容：");
    lines.push(
      c.earlyComp
        .map((u) => {
          const itemNote = u.items?.length ? `[帶 ${u.items.map((i) => i.nameTw).join("/")}]` : "";
          return `${u.nameTw}(${u.nameEn})${itemNote}`;
        })
        .join("、")
    );
  }

  if (c.augments?.length > 0) {
    lines.push(
      "",
      "✨ 推薦增幅裝置（Augments）：",
      c.augments
        .slice(0, 6)
        .map((a) => `${a.nameTw} (${a.nameEn})`)
        .join("、")
    );
  }

  if (c.augmentsTip) {
    lines.push("", `📌 核心提醒：${c.augmentsTip}`);
  }

  if (c.tips?.length > 0) {
    lines.push("", "💡 階段營運重點：");
    for (const t of c.tips.slice(0, 4)) {
      if (t.tip) lines.push(`• ${t.stage ? `[${t.stage}] ` : ""}${t.tip}`);
    }
  }

  if (c.url) {
    lines.push("", `🔗 攻略原頁：${c.url}`);
  }

  return lines.join("\n");
}

export function formatChampionCard(res) {
  if (!res.found) return res.message;
  const c = res.champion;
  const traits = c.traits.map((t) => `${t.nameTw} (${t.nameEn})`).join("・");
  const lines = [
    `⭐ ${c.nameTw} (${c.nameEn})｜${c.cost} 費`,
    `羈絆：${traits}`,
    `基礎：HP ${c.stats.hp ?? "-"}｜魔力 ${c.stats.initialMana ?? 0}/${c.stats.mana ?? "-"}｜射程 ${c.stats.range ?? "-"}｜攻速 ${c.stats.as ?? "-"}`,
  ];
  if (c.metaStats) {
    lines.push(`MetaTFT 數據：均名 ${c.metaStats.avg}｜出場率 ${c.metaStats.pickRate}%`);
  }
  lines.push("", `⚡ 技能｜${c.ability.nameTw} (${c.ability.nameEn})`, c.ability.descTw || c.ability.descEn);

  if (c.topItems.length > 0) {
    lines.push(
      "",
      "🛡️ 推薦出裝（MetaTFT BiS）：",
      c.topItems
        .slice(0, 6)
        .map((i) => `${i.nameTw} (${i.nameEn})`)
        .join("、")
    );
  }
  if (c.synergyArtifacts.length > 0) {
    lines.push(
      "",
      "🔮 契合神器：",
      c.synergyArtifacts
        .slice(0, 4)
        .map((a) => `${a.nameTw} (${a.nameEn})${a.avg ? ` [均名 ${a.avg}]` : ""}`)
        .join("、")
    );
  }
  if (c.tftAcademyComps.length > 0) {
    lines.push("", "♟️ 所屬主流陣容（TFTAcademy）：");
    for (const comp of c.tftAcademyComps.slice(0, 4)) {
      const bi = comp.items?.length
        ? ` → ${comp.items.map((i) => i.nameTw).join("/")}`
        : "";
      lines.push(`• [${comp.tier}] ${comp.title} (${comp.style})${bi}`);
    }
  }
  return lines.join("\n");
}

export function formatItemCard(res) {
  if (!res.found) return res.message;
  const it = res.item;
  const tag = it.isArtifact ? "🔮 神器 (Artifact)" : `🛡️ 裝備 (${it.category})`;
  const lines = [
    `${tag}｜${it.nameTw} (${it.nameEn})`,
    it.nameCn && it.nameCn !== it.nameTw ? `陸服譯名：${it.nameCn}` : null,
    it.statLineTw ? `屬性：${it.statLineTw}` : null,
    it.recipe?.length ? `合成：${it.recipe.map((r) => `${r.nameTw}(${r.nameEn})`).join(" + ")}` : null,
    it.metaStats
      ? `MetaTFT 數據：均名 ${it.metaStats.avg}｜前四 ${it.metaStats.top4Rate}%｜吃雞 ${it.metaStats.winRate}%`
      : null,
    "",
    `效果：${it.descTw || it.descEn}`,
  ].filter((x) => x !== null);

  if (it.bestHolders.length > 0) {
    lines.push("", "👤 最適合攜帶者：");
    for (const h of it.bestHolders.slice(0, 5)) {
      lines.push(`• ${h.nameTw} (${h.nameEn})｜${h.cost} 費${h.avg ? `｜均名 ${h.avg}` : ""}`);
    }
  }
  if (it.recommendedComps.length > 0) {
    lines.push("", "♟️ 拿到這件推薦玩這些陣容：");
    for (const c of it.recommendedComps.slice(0, 4)) {
      lines.push(`• [${c.tier}] ${c.title} (${c.style}) — 給 ${c.holderTw} (${c.holderEn})`);
    }
  }
  return lines.join("\n");
}

export function formatTopArtifacts(list, setId) {
  const lines = [`🔮 當季最強神器排行（MetaTFT｜${setId}）`, ""];
  list.forEach((a, idx) => {
    const holders = a.bestHolders
      .slice(0, 3)
      .map((h) => h.nameTw)
      .join("、");
    const avg = a.metaStats?.avg ?? "-";
    const top4 = a.metaStats?.top4Rate ?? "-";
    lines.push(`${idx + 1}. ${a.nameTw} (${a.nameEn})｜均名 ${avg} / 前四 ${top4}%`);
    if (holders) lines.push(`   推薦給：${holders}`);
  });
  lines.push("", "💡 輸入任一神器名稱（例如「惡鯊火箭」或「Fishbones」）可看詳細效果與對應陣容！");
  return lines.join("\n");
}

export function formatTopItems(list, setId) {
  const lines = [`🛡️ 當季最強合成裝備排行（MetaTFT｜${setId}）`, ""];
  list.forEach((it, idx) => {
    const holders = it.bestHolders
      .slice(0, 3)
      .map((h) => h.nameTw)
      .join("、");
    lines.push(`${idx + 1}. ${it.nameTw} (${it.nameEn})｜均名 ${it.metaStats.avg} / 前四 ${it.metaStats.top4Rate}%`);
    if (holders) lines.push(`   常見給：${holders}`);
  });
  return lines.join("\n");
}

export function formatTraitCard(res) {
  if (!res.found) return res.message;
  const t = res.trait;
  const lines = [
    `🧩 羈絆｜${t.nameTw} (${t.nameEn})`,
    t.nameCn && t.nameCn !== t.nameTw ? `陸服譯名：${t.nameCn}` : null,
    t.breakpoints.length ? `觸發門檻：${t.breakpoints.join(" / ")}` : null,
    "",
    t.descTw || t.descEn,
    "",
    `所屬角色（${t.units.length} 位）：`,
    t.units.map((u) => `${u.nameTw}(${u.cost}費)`).join("、"),
  ].filter((x) => x !== null);
  return lines.join("\n");
}

export function formatTranslation(res) {
  if (!res.found) {
    return `在當前賽季 (${res.setId}) 中找不到「${res.query}」的中英對照資料。`;
  }
  const lines = [`🌐 中英雙向翻譯（${res.setId}）｜查詢：${res.query}`, ""];
  for (const m of res.matches) {
    const cnPart = m.nameCn && m.nameCn !== m.nameTw ? `｜陸服：${m.nameCn}` : "";
    lines.push(`• [${m.type}] ${m.nameTw} ⇄ ${m.nameEn}${cnPart}`);
    if (m.extra) lines.push(`  ${m.extra}`);
  }
  return lines.join("\n");
}
