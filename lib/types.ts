export type Card = {
  key: string;
  name: string; // 英語名（公式API）
  ja?: string; // 日本語名
  nick?: string[]; // 俗称（先頭を画面の表示名に使う）
  elixir: number;
  type?: string;
  rarity: string;
  id: number;
  icon?: string; // 通常の画像
  evoIcon?: string; // 進化の画像（あれば進化可能）
  heroIcon?: string; // ヒーローの画像（あればヒーロー化可能）
};

/** デッキ内のカード表記: "key"（通常） / "key:evo"（進化） / "key:hero"（ヒーロー） */
export type Variant = "normal" | "evo" | "hero";

export type Player = {
  tag: string; // "#" なしの大文字
  name?: string;
  team?: string;
  addedAt: string;
};

export type GameResult = "win" | "loss" | null; // 自チームから見た勝敗

export type Game = {
  id: string;
  deck: string[]; // 相手のカードkey（最大8）
  result: GameResult;
  ourCrowns?: number;
  oppCrowns?: number;
  createdAt: string;
  source: "manual" | "api";
};

export type Match = {
  id: string;
  opponentTag: string | null;
  noRepeatRule: boolean; // 前の試合で使ったカードは使えないルール
  games: Game[];
  startedAt: string;
};

export type DB = {
  players: Player[];
  match: Match;
  history: Match[];
  updatedAt: string;
};

// 公式APIのバトルログ（使う部分のみ）
export type ApiBattle = {
  type: string;
  battleTime: string; // 20261219T150000.000Z
  gameMode?: { id: number; name: string };
  team: ApiBattlePlayer[];
  opponent: ApiBattlePlayer[];
};

export type ApiBattlePlayer = {
  tag: string;
  name: string;
  crowns: number;
  cards: ApiCard[];
};

export type ApiCard = {
  id: number;
  name: string;
  level?: number;
  elixirCost?: number;
  rarity?: string;
  evolutionLevel?: number;
  maxEvolutionLevel?: number;
  iconUrls?: { medium?: string; evolutionMedium?: string; heroMedium?: string };
};
