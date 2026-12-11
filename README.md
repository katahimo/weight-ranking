# ものとその重さ ランキング（Omosa Ranking）

小学校1・2年生向けの算数・理科・総合の授業で使える、**身の回りのものから生き物・乗り物・自然・宇宙まで「重さ（kg）」を比べてランキング化する**学習アプリです。

子どもたちの「これって何キロくらい？」という発言をキーボードや音声入力でそのまま入力でき、出典付きの辞書データ（240件以上）または AI(Gemini / Claude)による推定で即座に重さを表示し、重い順・軽い順にグラフ付きでランキング化します。

---

## 主な機能

- **低学年でも読みやすい表示**
  - 漢字すべてにふりがな（`<ruby>`）を自動表示
  - 万・億・兆・京・垓・𥝱…まで 4 桁ごとに色分けされた「位取り表」と「大きな数のなまえ」早見表
  - 1kg 未満は `g` 単位で表示し、1g 未満の極小の世界（ミジンコ・プランクトン・バクテリア・ウイルス・原子・電子・ニュートリノなど）は有効数字1桁の分数（例：`1/1000 g`、`2/100億 g`、`1/1兆 g`）で分かりやすく表示
  - 月・惑星・星・銀河などの宇宙スケールでは自動的に星空テーマへ切替
- **声でも入力できる検索バー（ネタバレなし）**
  - テキスト入力に加え、Web Speech API（`ja-JP`）による音声入力に対応
  - 授業中に子どもの発想を邪魔しないよう、予測候補やネタバレ例は非表示
  - ひらがな・カタカナ・漢字・表記ゆれを吸収して登録辞書から近いものを自動マッチ
- **グラフ統合ランキング（重い順 / 軽い順 & 6分野別）**
  - 分野：`生き物（人・動物・植物）` / `身の回りのもの` / `乗り物` / `建物・名所` / `自然（山・海・雲）` / `宇宙・星`
  - 各行に対数スケールの重さグラフを統合し、「重い順（大きいものランキング）」と「軽い順（小さいものランキング）」をワンクリックで切替可能
  - ランキングの JSON 書き出し・読み込み・クリア機能
- **授業サポート機能**
  - **よそうモード**：重さを隠した状態で登場させ、みんなで予想してから答え合わせ
  - **データ管理（辞書編集）**：240件以上の登録データの閲覧・検索・編集・新規追加・初期化に対応
  - **出典リンク & Google検索リンク**：各アイテムに公的機関・一次情報への出典URLと、すぐに写真や解説を見られる Google検索リンクを併記
- **AI推定(Gemini / Claude)**
  - 辞書にないものは、選択した AI(Gemini または Claude)が重さを推定する(ふりがな付き説明・身近なものとの比較も生成)
  - 画面右上の「AIせってい」で、使う AI・API キー・モデルを設定する。設定はブラウザの `localStorage` に保存する
  - 既定のモデルは Gemini が `gemini-3.5-flash-lite`、Claude が `claude-opus-5-5`(推論量 `low`)。モデル一覧は各社 API から取得して選べる

---

## 公開先

https://omosa.katahimo.com/ (GitHub Pages。main への push で `.github/workflows/pages.yml` が公開する)

---

## 構成

サーバーを持たない静的サイト。AI の呼び出しはブラウザから各社 API へ直接行う。

| 項目 | 内容 |
| --- | --- |
| フロントエンド | React 19, TypeScript, Vite, Tailwind CSS v4, Motion, Lucide Icons |
| AI SDK | `@google/genai`(Gemini)、`@anthropic-ai/sdk`(Claude、`dangerouslyAllowBrowser` でブラウザから呼ぶ)、`zod`(応答の型) |
| データ保存 | 辞書編集・ランキング・AI 設定(API キーを含む)はブラウザの `localStorage` |
| 推定結果のキャッシュ | 同じ語・同じモデルの推定はページを開いている間メモリに保持し、API を再度呼ばない |

### API キーの扱い

- API キーは利用者のブラウザの `localStorage` にだけ保存し、Google(generativelanguage.googleapis.com)または Anthropic(api.anthropic.com)へ直接送る。このサイトの配信元には送らない
- 同じブラウザで開いたページのスクリプトからは読み取れる。共用端末では授業後に「AIせってい」でキーを削除する
- 利用料金は各キーの持ち主に請求される。Claude は Claude Console、Gemini は Google AI Studio で利用上限を設定しておく

---

## ローカルで動かす

Node.js 20 以上が必要。

```bash
npm install
npm run dev
```

http://localhost:3000 を開き、「AIせってい」で API キーを入れる。.env は使わない。

| コマンド | 内容 |
| --- | --- |
| `npm run dev` | 開発サーバーを起動(ポート 3000) |
| `npm run build` | `dist/` に静的ファイルを出力 |
| `npm run preview` | ビルド結果をポート 3000 で確認 |
| `npm run lint` | TypeScript の型検査 |

---

## 主なディレクトリ構成

```text
├── .github/workflows/pages.yml       # GitHub Pages への公開
├── index.html                        # HTML エントリポイント
└── src/
    ├── App.tsx                       # アプリ本体・状態管理
    ├── ai/                           # AI 推定(settings / gemini / claude / 応答スキーマ)
    ├── types.ts                      # 共通型定義
    ├── components/
    │   ├── SearchBar.tsx             # テキスト・音声入力バー
    │   ├── ItemStage.tsx             # 選択中アイテムの表示・位取り表・出典/AI検索リンク
    │   ├── NumberGrid.tsx            # 4桁区切りの位取り表コンポーネント
    │   ├── RankingBoard.tsx          # 総合・分野別ランキング & 重さのかいだん
    │   ├── DictionaryManager.tsx     # 辞書データの閲覧・追加・編集・削除
    │   ├── BigNumbersModal.tsx       # 大きな数のなまえ早見表
    │   ├── AiModelSettingsModal.tsx  # AI・APIキー・モデルの設定画面
    │   └── RubyText.tsx              # 「漢字{ふりがな}」パーサー
    ├── data/
    │   ├── defaultItems.ts           # 基本辞書データ（出典付き）
    │   └── extraAnimals.ts           # 生き物（動物・植物・人・果物等）拡張辞書データ
    └── utils/
        ├── weightMath.ts             # 重さの比較・表記変換・辞書マッチング・AI検索URL生成
        └── sound.ts                  # Web Audio API 効果音・ファンファーレ
```

