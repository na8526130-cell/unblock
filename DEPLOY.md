# kaito デプロイ手順（Render / Vercel / GAS）

表記・UI・機能・デザインはすべて同一のコードベースからビルドされます。

---

## 1. Render（フル機能推奨：Scramjet + Wisp + 海斗サービス全対応）

1. このプロジェクトを GitHub リポジトリへプッシュします。
2. Render で **New + → Blueprint** を選び、リポジトリを接続します。
3. 同梱の `render.yaml` が自動で読み込まれます（Node 22 / `npm install && npm run build` / `npx tsx server.ts`）。
4. デプロイ完了後、`https://<サービス名>.onrender.com/scramjet-health` で稼働を確認できます。

---

## 2. Vercel（フロントエンド＋サーバーレスAPI）

1. このプロジェクトを GitHub リポジトリへプッシュします。
2. Vercel で **Add New → Project** を選び、リポジトリをインポートします。
3. 同梱の `vercel.json` が自動で適用されます（`dist/` 配信・Service Worker / WASM ヘッダー・`/api/*` ルーティング）。
4. **補足**: Vercel Functions は常駐 WebSocket（`/wisp/`）と長時間 ffmpeg ストリームに非対応のため、プロキシ通信時は設定画面の「Wisp サーバー」で **MercuryWorkshop 公開Wisp** または **Render の `wss://<サービス名>.onrender.com/wisp/`** を利用してください（自動切替がオンの場合は自動で切り替わります）。

---

## 3. Google Apps Script（GAS）

同梱の `gas/` フォルダを使用します。

1. 最新のビルドから `gas/index.html` を再生成する場合:
   ```bash
   npm run build:gas
   ```
2. Google Apps Script で新規プロジェクトを作成し、以下を貼り付けます:
   - `gas/Code.gs` → `コード.gs`
   - `gas/index.html` → 新規 HTML ファイル `index.html`
   - `gas/appsscript.json` → プロジェクト設定で「`appsscript.json` マニフェスト ファイルをエディタで表示する」をオンにして貼り付け
3. **フル機能で動かす場合（推奨）**:
   プロジェクト設定 → **スクリプト プロパティ** に以下を追加してください（末尾スラッシュなし）。
   - キー: `BACKEND_URL`
   - 値: `https://<RenderのURL>`
   ※ `BACKEND_URL` を設定すると、表記・UI・デザイン・機能（Scramjet / Wisp / 海斗サービス）が一切変わらないまま GAS のウェブアプリ URL から全機能を利用できます。
   ※ `BACKEND_URL` が未設定の場合は、GAS サンドボックス上で単一 HTML 版の kaito UI がそのまま表示されます（GAS の仕様上、WebSocket・Service Worker・Node.js サーバーは動作しません）。
4. **デプロイ → 新しいデプロイ → ウェブアプリ** を選び、アクセスできるユーザーを必要に応じて設定して公開します。
