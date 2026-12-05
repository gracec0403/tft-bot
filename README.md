# ♟️ TFT Bot（$0 免費 LINE & Discord 戰棋助手）

專為聯盟戰棋（TFT）設計的個人 AI 助手，**只使用當季即時資料**，徹底避免舊賽季幻覺與翻譯錯誤。

## 核心特色
- **只抓當季最新資料**：自動偵測 MetaTFT 當前賽季，整合 **MetaTFT（三語官方圖鑑＋勝率統計）** 與 **TFTAcademy（S/A/B 陣容攻略）**。
- **三向精準翻譯**：內建當季繁體中文（台服）／英文／簡體中文對照表 ＋ 常見黑話（羊刀、青龍刀、魚骨頭、IE、JG 等）。
- **神器反查陣容**：輸入任意神器直接看效果、MetaTFT 勝率、最適合攜帶者與對應推薦陣容。
- **完全 $0 免費運行**：GitHub Actions（每日更新資料）＋ Cloudflare Workers（Bot 後端）＋ Google AI Studio（免費 Gemini API）＋ LINE Messaging API（免費被動回覆）＋ Discord（Phase 2）。

---

## 本機立刻試玩（不需任何雲端帳號）

```bash
# 1. 同步當季最新 MetaTFT + TFTAcademy 資料
npm run sync

# 2. 在終端機開始試問
npm run chat
```

> 沒有設定 `GEMINI_API_KEY` 也能直接用所有速查功能（`陣容`、`神器排行`、`新賽季`、`阿璃`、`惡鯊火箭`、`翻譯 Fishbones`）。  
> 複製 `.env.example` 為 `.env` 並填入免費 Google AI Studio Key，就能用自然語言自由對話！

---

## Phase 1：免費上雲端接 LINE Bot（約 10 分鐘，完全免信用卡）

### 步驟 1：拿免費 Gemini API Key
1. 前往 [Google AI Studio](https://aistudio.google.com/apikey) 用 Google 帳號登入。
2. 點 **Create API Key**，複製存好（這就是 `GEMINI_API_KEY`）。

### 步驟 2：建立 LINE Messaging API Bot
1. 前往 [LINE Developers Console](https://developers.line.biz/console/) 用你的 LINE 帳號登入。
2. 建立一個 Provider（例如 `MyTFTBot`）→ 建立 **Messaging API Channel**。
3. 在 **Basic settings** 頁底複製 **Channel secret**（`LINE_CHANNEL_SECRET`）。
4. 在 **Messaging API** 頁：
   - 拉到最底點 **Issue** 產生 **Channel access token**（`LINE_CHANNEL_ACCESS_TOKEN`）。
   - 找到 **LINE Official Account features** → 關閉「Auto-reply messages（自動回應訊息）」，開啟「Webhook」。
   - 掃頁面的 QR Code 把自己的 Bot 加為好友！

### 步驟 3：推上 GitHub（開啟每日自動更新當季資料）
1. 在 GitHub 建一個新的 **Public** repository（例如 `tft-bot`，設 Public 才能讓 Cloudflare Worker 免費讀 raw JSON，裡面只放公開遊戲資料，**絕對不要把 `.env` 推上去**）。
2. 把這個資料夾推上去後，點 GitHub 上方 **Actions** 分頁啟用 `Sync Current-Set TFT Data`，以後每天台灣時間早上 6 點會自動抓最新賽季資料，改版當天也可以手動按 **Run workflow** 立刻更新！
3. 打開 `wrangler.toml`，把 `DATA_URL` 改成：
   `https://raw.githubusercontent.com/<你的GitHub帳號>/tft-bot/main/data/tft-data.json`

### 步驟 4：免費部署到 Cloudflare Workers
1. 註冊免費 [Cloudflare 帳號](https://dash.cloudflare.com/sign-up)（免信用卡）。
2. 在專案目錄執行：
   ```bash
   npx wrangler login
   npx wrangler secret put GEMINI_API_KEY
   npx wrangler secret put LINE_CHANNEL_SECRET
   npx wrangler secret put LINE_CHANNEL_ACCESS_TOKEN
   npx wrangler deploy
   ```
3. 部署成功會拿到一個網址，例如：`https://tft-bot.<你的名稱>.workers.dev`
4. 回到 LINE Developers → **Messaging API** → **Webhook URL** 填入：
   `https://tft-bot.<你的名稱>.workers.dev/webhook/line`  
   按 **Verify** 顯示 Success 並開啟 **Use webhook**，立刻就可以在手機／電腦 LINE 開始跟自己的 TFT Bot 聊天！

---

## Phase 2：加掛 Discord Bot（共用同一個 Worker，一樣 $0）
後端已內建 `/webhook/discord`（[src/adapters/discord.js](src/adapters/discord.js)），等你 LINE 用順手後：
1. 到 [Discord Developer Portal](https://discord.com/developers/applications) 建一個 Application，拿 `PUBLIC KEY` 與 `APPLICATION ID`。
2. 執行 `npx wrangler secret put DISCORD_PUBLIC_KEY` 與 `DISCORD_APPLICATION_ID`。
3. 在 Discord Developer Portal 的 **Interactions Endpoint URL** 填入：
   `https://tft-bot.<你的名稱>.workers.dev/webhook/discord`
4. 註冊斜線指令（`/ask`、`/comps`、`/champ`、`/artifact`、`/translate`、`/set`）並邀請進你的伺服器即可雙平台共用！
