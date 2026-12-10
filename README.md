# ものとその重さ ランキング（Omosa Ranking）

小学校1・2年生向けの算数・理科・総合の授業で使える、**身の回りのものから生き物・乗り物・自然・宇宙まで「重さ（kg）」を比べてランキング化する**学習アプリです。

子どもたちの「これって何キロくらい？」という発言をキーボードや音声入力でそのまま入力でき、出典付きの辞書データ（219件以上）または Gemini AI による推定で即座に重さを表示し、重い順にランキング化します。

---

## 主な機能

- **低学年でも読みやすい表示**
  - 漢字すべてにふりがな（`<ruby>`）を自動表示
  - 万・億・兆・京・垓・𥝱…まで 4 桁ごとに色分けされた「位取り表」と「大きな数のなまえ」早見表
  - 1kg 未満の軽いものは `g` / `mg` 表記を補助表示
  - 月・惑星・星・銀河などの宇宙スケールでは自動的に星空テーマへ切替
- **声でも入力できる検索バー（ネタバレなし）**
  - テキスト入力に加え、Web Speech API（`ja-JP`）による音声入力に対応
  - 授業中に子どもの発想を邪魔しないよう、予測候補やネタバレ例は非表示
  - ひらがな・カタカナ・漢字・表記ゆれを吸収して登録辞書から近いものを自動マッチ
- **総合ランキング & 6分野別ランキング**
  - 分野：`生き物（人・動物・植物）` / `身の回りのもの` / `乗り物` / `建物・名所` / `自然（山・海・雲）` / `宇宙・星`
  - 対数スケールの「重さのかいだん」グラフと、総合1位・分野1位更新時のファンファーレ演出
  - ランキングの JSON 書き出し・読み込み・クリア機能
- **授業サポート機能**
  - **よそうモード**：重さを隠した状態で登場させ、みんなで予想してから答え合わせ
  - **データ管理（辞書編集）**：219件以上の登録データの閲覧・検索・編集・新規追加・初期化に対応
  - **出典リンク & Google AI検索リンク**：各アイテムに公的機関・一次情報への出典URLと、写真つきで深掘りできる Google AI検索リンクを併記
- **AI推定 & AIモデル設定**
  - 辞書にないものはサーバー経由で Gemini API が重さを推定（ふりがな付き説明・身近なものとの比較も自動生成）
  - 画面の「AIモデル」設定から、利用可能な Gemini モデル一覧を取得して使用するモデルを選択可能（選択内容はブラウザの `localStorage` に保存、デフォルトは軽量な `gemini-3.5-flash-lite`）

---

## 技術スタック

- **フロントエンド**：React 19, TypeScript, Vite, Tailwind CSS v4, Motion, Lucide Icons
- **バックエンド**：Node.js, Express, TypeScript (`tsx`)
- **AI SDK**：`@google/genai`（サーバーサイド専用）
- **データ保存**：辞書編集・ランキング・選択モデルはブラウザの `localStorage` に保存

---

## セットアップ方法（ローカル実行）

### 1. 事前準備

- Node.js 20 以上
- Gemini API キー（[Google AI Studio](https://aistudio.google.com/apikey) から取得可能）

### 2. インストール

```bash
git clone <このリポジトリのURL>
cd <リポジトリ名>
npm install
```

### 3. 環境変数の設定

`.env.example` をコピーして `.env` を作成し、ご自身の `GEMINI_API_KEY` を設定します。

```bash
cp .env.example .env
```

`.env` の内容：

```env
GEMINI_API_KEY="ここに取得したGemini APIキーを入力"
```

> **セキュリティ上の注意**
> - `.env` は `.gitignore` に含まれており、GitHub へはアップロードされません。
> - API キーはブラウザ（`localStorage` 等）には保存せず、サーバー（`server.ts`）側でのみ読み込む構成になっています。

### 4. 開発サーバーの起動

```bash
npm run dev
```

ブラウザで `http://localhost:3000` を開くとアプリが表示されます。

### 5. 本番ビルドと起動

```bash
npm run build
NODE_ENV=production npm start
```

---

## API エンドポイント（サーバー側）

| メソッド | パス | 説明 |
| --- | --- | --- |
| `GET` | `/api/models` | 利用可能な Gemini テキスト生成モデル一覧を取得（`?refresh=1` でキャッシュ更新） |
| `POST` | `/api/estimate-weight` | `{ query, model? }` を受け取り、重さ（kg）と低学年向け説明を JSON で推定 |

※ サーバーには同一クエリのインメモリキャッシュ（最大500件）と、IP ごとの簡易レート制限（1分あたり15回）が組み込まれています。

---

## 主なディレクトリ構成

```text
├── server.ts                         # Express サーバー & Gemini API プロキシ
├── index.html                        # HTML エントリポイント
├── .env.example                      # 環境変数テンプレート
└── src/
    ├── App.tsx                       # アプリ本体・状態管理
    ├── types.ts                      # 共通型定義
    ├── components/
    │   ├── SearchBar.tsx             # テキスト・音声入力バー
    │   ├── ItemStage.tsx             # 選択中アイテムの表示・位取り表・出典/AI検索リンク
    │   ├── NumberGrid.tsx            # 4桁区切りの位取り表コンポーネント
    │   ├── RankingBoard.tsx          # 総合・分野別ランキング & 重さのかいだん
    │   ├── DictionaryManager.tsx     # 辞書データの閲覧・追加・編集・削除
    │   ├── BigNumbersModal.tsx       # 大きな数のなまえ早見表
    │   ├── AiModelSettingsModal.tsx  # Gemini モデル一覧取得・選択モーダル
    │   └── RubyText.tsx              # 「漢字{ふりがな}」パーサー
    ├── data/
    │   ├── defaultItems.ts           # 基本辞書データ（出典付き）
    │   └── extraAnimals.ts           # 生き物（動物・植物・人・果物等）拡張辞書データ
    └── utils/
        ├── weightMath.ts             # 重さの比較・表記変換・辞書マッチング・AI検索URL生成
        └── sound.ts                  # Web Audio API 効果音・ファンファーレ
```

---

## npm スクリプト

- `npm run dev`：開発サーバーを起動（ポート `3000`）
- `npm run build`：フロントエンドを `dist/` にビルド
- `npm start`：本番モードでサーバーを起動
- `npm run lint`：TypeScript の型チェック（`tsc --noEmit`）を実行
