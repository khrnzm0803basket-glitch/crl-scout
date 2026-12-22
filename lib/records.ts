// 選手データ管理・傾向分析・ドラフト補助で共通の記録データ（Redisキー crl-scout:records）
// 相手情報ツール（crl-scout:db）とは別に保存する。カードは "key" / "key:evo" / "key:hero" 表記。

/** own: 担当選手 / pro: 傾向を追うプロ選手 / opponent: その他の相手 */
export type PlayerSide = "own" | "pro" | "opponent";

export type RecordPlayer = {
  tag: string; // "#" なしの大文字
  name?: string;
  team?: string;
  side: PlayerSide;
  addedAt: string;
  // 練習の取り込みで手で直した内容（対戦時刻 ISO で指定）
  excludedBattles?: string[]; // リマッチなどで数えない試合
  duelStarts?: string[]; // ここから新しいデュエルとして区切る試合
};

/** practice: クラン内フレバト / tournament: 大会 */
export type MatchKind = "practice" | "tournament";

export type RecordGame = {
  n: number; // 何戦目（1から）
  ourDeck: string[]; // 自分側（ourTag）のデッキ
  oppDeck: string[]; // 相手側（oppTag）のデッキ
  result: "win" | "loss" | null; // ourTag から見た勝敗
  ourCrowns?: number;
  oppCrowns?: number;
  hardCards?: string[]; // きつかった相手のカード
  keyCards?: string[]; // 刺さった自分のカード
  memo?: string;
  source: "manual" | "api";
  battleTime?: string; // APIで照合したときの対戦時刻（ISO）
};

export type RecordMatch = {
  id: string;
  kind: MatchKind;
  event?: string; // 大会名
  round?: string;
  date: string; // YYYY-MM-DD
  format: 3 | 5; // BO3 / BO5
  ourTag: string; // 記録の主役（担当選手やプロ選手）
  oppTag: string;
  games: RecordGame[];
  status: "live" | "done";
  createdAt: string;
  updatedAt: string;
};

export type RecordsDB = {
  players: RecordPlayer[];
  matches: RecordMatch[];
  updatedAt: string;
};

export function matchScore(m: { games: Pick<RecordGame, "result">[] }): { wins: number; losses: number } {
  let wins = 0;
  let losses = 0;
  for (const g of m.games) {
    if (g.result === "win") wins++;
    else if (g.result === "loss") losses++;
  }
  return { wins, losses };
}

/** どちらかが過半数を取ったか */
export function isDecided(m: { games: Pick<RecordGame, "result">[]; format: RecordMatch["format"] }): boolean {
  const { wins, losses } = matchScore(m);
  const need = Math.ceil(m.format / 2);
  return wins >= need || losses >= need;
}
