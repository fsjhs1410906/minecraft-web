# Zyeloe Bridge 範例

這是一個最小可部署的 Node.js Web Service，用來驗證 Zyeloe 的「配對碼 → bridge token → heartbeat」流程。它只處理身份與連線狀態，不會注入遊戲、不會修改 Minecraft 封包，也不會執行任何遊戲內功能。實際遊戲功能必須由你自己的 Bedrock server plugin、proxy 或合法的遊戲整合層實作。

## 直接部署到 Render

1. 將這個 `bridge/` 目錄放在 GitHub repository 中。
2. 在 Render 選擇 **New → Blueprint**，選取 repository 內的 `bridge/render.yaml`。
3. Render 會建立一個 Web Service，並在部署完成後提供網址，例如：

```text
https://zyeloe-bridge.onrender.com
```

4. 在 Render 的 Environment 填入：

```text
ZYELOE_API_BASE_URL=https://你的 Zyeloe 網站網址
ZYELOE_PAIRING_CODE=Dashboard 產生的 8 碼配對碼
ZYELOE_DEVICE_NAME=我的 Bedrock Bridge
ZYELOE_DEVICE_ID=你自己產生的穩定裝置 ID
ZYELOE_PLATFORM=PC
```

5. 重新部署後測試：

```text
https://你的-bridge.onrender.com/health
```

看到類似以下內容就代表 Web Service 正常：

```json
{
  "status": "ok",
  "service": "zyeloe-bridge",
  "paired": true
}
```

這個網址就是要填入 Zyeloe 安全設定卡的 `ZYELOE_BRIDGE_URL`。

## 本機執行

需要 Node.js 20 或以上：

```bash
cd bridge
export PORT=10000
export ZYELOE_API_BASE_URL="https://你的 Zyeloe 網址"
export ZYELOE_PAIRING_CODE="從 Dashboard 複製的 8 碼配對碼"
export ZYELOE_DEVICE_NAME="我的 Bedrock Bridge"
export ZYELOE_DEVICE_ID="你自己產生的穩定裝置 ID"
export ZYELOE_PLATFORM="PC"
npm start
```

本機測試：

```bash
curl http://localhost:10000/health
```

第一次執行會呼叫 `POST /api/game/pair`，取得 bridge token，並以檔案權限 `0600` 保存到 `.zyeloe-bridge-token.json`。之後每 30 秒呼叫 `POST /api/game/heartbeat`。

Render 免費服務的檔案系統可能在重新部署或重啟後重置，因此重新啟動後可能需要從 Zyeloe Dashboard 產生新的配對碼，再更新 `ZYELOE_PAIRING_CODE` 並重新部署。正式長期使用時，應把 token 放在 Render Secret Environment Variable 或使用持久化儲存。

## API 流程

配對請求：

```json
POST /api/game/pair
{
  "pairingCode": "AB12CD34",
  "deviceName": "我的 Bedrock Bridge",
  "platform": "PC",
  "deviceId": "stable-device-id"
}
```

心跳請求：

```json
POST /api/game/heartbeat
{
  "token": "zyl_..."
}
```

不要把 `bridgeToken` 放進前端、Git、聊天訊息或公開 log。

## 接上真正的 Bedrock 整合

這個範例故意只做到授權層。要接上實際伺服器，請在你自己的 Bedrock plugin 或 proxy 中：

1. 產生一個穩定的 `deviceId`。
2. 在 bridge 啟動時完成 Zyeloe 配對。
3. 將取得的 `bridgeToken` 保存在伺服器端。
4. 讓 plugin 依照 heartbeat 回應更新玩家連線與授權狀態。
5. 再由你的 plugin 呼叫 Zyeloe 其他授權 API，或在伺服器端實作你允許的 VIP 功能。

目前 Zyeloe 尚未提供遊戲內功能執行 API；這部分需要先決定你的 Bedrock server 軟體、plugin API、功能清單與伺服器規則。
