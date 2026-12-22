// 記録データからの集計（担当選手の振り返りとプロ選手の傾向）。画面側で計算する。
import { baseKey, cardByKey, cardName } from "./cards";
import { cardKind } from "./draftAdvice";
import { battleIndex } from "./dupes";
import type { MatchKind, RecordMatch, RecordsDB } from "./records";

// デッキの型は勝ち筋カードで決める。上にあるほど優先（推測の並び。運用で直す）
export const WIN_CONDITIONS = [
  "golem", "lava-hound", "electro-giant", "elixir-golem", "giant", "goblin-giant", "royal-giant", "minion-giant", "three-musketeers",
  "x-bow", "mortar", "graveyard", "goblin-drill", "balloon", "royal-hogs", "hog-rider", "ram-rider", "battle-ram",
  "miner", "goblin-barrel", "wall-breakers", "skeleton-barrel", "sparky", "mega-knight", "pekka", "giant-skeleton",
  "royal-recruits", "elite-barbarians",
  "rune-giant", // 他の勝ち筋の補助で入ることも多いので最後に見る
];

/** 型の代表カード。勝ち筋カードがないデッキは一番重いユニット（なければ建物、呪文）で呼ぶ。デッキが空なら "" */
export function archetypeOf(deck: string[]): string {
  const keys = [...new Set(deck.map(baseKey))];
  return WIN_CONDITIONS.find((w) => keys.includes(w)) ?? keys.sort(compareMain)[0] ?? "";
}
const KIND_ORDER = { troop: 0, building: 1, spell: 2 };
function compareMain(a: string, b: string): number {
  const el = (k: string) => cardByKey(k)?.elixir ?? 0;
  return KIND_ORDER[cardKind(a)] - KIND_ORDER[cardKind(b)] || el(b) - el(a) || a.localeCompare(b);
}
export function archetypeLabel(a: string): string {
  return a ? cardName(a) : "不明";
}
/** 勝ち筋カードがなく、代表カードの名前で呼んでいる型か */
export function isFallbackArch(a: string): boolean {
  return !WIN_CONDITIONS.includes(a);
}

/** 選手から見た1戦（ourTag 側でも oppTag 側でも、その選手が「自分」になるようにそろえる） */
export type PGame = {
  matchId: string;
  kind: MatchKind;
  date: string;
  format: 3 | 5;
  n: number;
  oppTag: string;
  myDeck: string[];
  oppDeck: string[];
  result: "win" | "loss" | null;
  myArch: string;
  oppArch: string;
  hardCards: string[]; // 自分にとってきつかった相手カード
  keyCards: string[]; // 刺さった自分のカード
  scoreBefore: [number, number]; // この試合の前のマッチスコア（自分-相手）
  prevResult: "win" | "loss" | null; // 直前の試合の結果
  prevOppArch: string | null; // 直前の試合の相手の型
};

export function gamesOf(db: RecordsDB, tag: string, kinds: MatchKind[]): PGame[] {
  const out: PGame[] = [];
  // その選手が記録の主役のマッチを先に見る（きつかった・刺さったカードは主役側の入力のため）
  const ms = db.matches
    .filter((m) => kinds.includes(m.kind) && (m.ourTag === tag || m.oppTag === tag))
    .sort((a, b) => Number(b.ourTag === tag) - Number(a.ourTag === tag));
  // 両方の選手で取り込むと同じ試合が2つのマッチに入るので、APIの対戦時刻が同じ試合は1回だけ数える
  const seen = battleIndex();
  for (const m of ms) {
    const games = m.games.filter((g) => !g.battleTime || !seen.has(m.ourTag, m.oppTag, g.battleTime));
    for (const g of games) if (g.battleTime) seen.add(m.ourTag, m.oppTag, g.battleTime);
    if (games.length === 0) continue;
    const mm = games.length === m.games.length ? m : { ...m, games: games.map((g, i) => ({ ...g, n: i + 1 })) };
    for (const d of splitDuels(mm)) out.push(...flatten(d, m.ourTag === tag));
  }
  return out;
}

/**
 * 練習（クラン内フレバト）は3試合で1デュエル（BO3）として数える。
 * 以前の取り込みで1マッチに4試合以上入っている記録も、古い順に3試合ずつ区切って別デュエル扱いにする。
 */
function splitDuels(m: RecordMatch): RecordMatch[] {
  if (m.kind !== "practice" || m.games.length <= 3) return [m];
  const games = [...m.games].sort((a, b) => a.n - b.n);
  const out: RecordMatch[] = [];
  for (let i = 0; i < games.length; i += 3) {
    out.push({ ...m, id: `${m.id}#${i / 3 + 1}`, format: 3, games: games.slice(i, i + 3).map((g, j) => ({ ...g, n: j + 1 })) });
  }
  return out;
}

function flatten(m: RecordMatch, asOur: boolean): PGame[] {
  const games = [...m.games].sort((a, b) => a.n - b.n);
  let w = 0;
  let l = 0;
  const res: PGame[] = [];
  games.forEach((g, i) => {
    const myDeck = asOur ? g.ourDeck : g.oppDeck;
    const oppDeck = asOur ? g.oppDeck : g.ourDeck;
    const result = g.result === null ? null : asOur ? g.result : g.result === "win" ? "loss" : "win";
    const prev = res.at(-1);
    res.push({
      matchId: m.id,
      kind: m.kind,
      date: m.date,
      format: m.format,
      n: g.n,
      oppTag: asOur ? m.oppTag : m.ourTag,
      myDeck,
      oppDeck,
      result,
      myArch: archetypeOf(myDeck),
      oppArch: archetypeOf(oppDeck),
      // きつかった・刺さったカードは記録の主役（ourTag）側の視点なので、主役のときだけ使う
      hardCards: asOur ? g.hardCards ?? [] : [],
      keyCards: asOur ? g.keyCards ?? [] : [],
      scoreBefore: [w, l],
      prevResult: prev ? prev.result : null,
      prevOppArch: prev ? prev.oppArch : null,
    });
    if (result === "win") w++;
    else if (result === "loss") l++;
    void i;
  });
  return res;
}

export type Tally = { key: string; games: number; wins: number; decided: number };
const rate = (t: { wins: number; decided: number }) => (t.decided ? t.wins / t.decided : null);
export const winRate = rate;

function tally(games: PGame[], keyOf: (g: PGame) => string[]): Tally[] {
  const m = new Map<string, Tally>();
  for (const g of games) {
    for (const k of new Set(keyOf(g))) {
      const t = m.get(k) ?? { key: k, games: 0, wins: 0, decided: 0 };
      t.games++;
      if (g.result) t.decided++;
      if (g.result === "win") t.wins++;
      m.set(k, t);
    }
  }
  return [...m.values()].sort((a, b) => b.games - a.games || (rate(b) ?? 0) - (rate(a) ?? 0));
}

function count(xs: string[]): { key: string; count: number }[] {
  const m = new Map<string, number>();
  for (const x of xs) m.set(x, (m.get(x) ?? 0) + 1);
  return [...m.entries()].map(([key, count]) => ({ key, count })).sort((a, b) => b.count - a.count);
}

export type ArchReport = Tally & {
  hard: { key: string; count: number }[];
  strong: { key: string; count: number }[];
  vs: Tally[]; // 相手の型ごとの成績
};

export type DeckTally = Tally & { deck: string[] };

export type PlayerReport = {
  games: number;
  played: number; // デッキを記録した試合数
  matches: number;
  matchWins: number;
  matchLosses: number;
  wins: number;
  decided: number;
  cards: Tally[]; // カード採用率（通常・進化・ヒーローは同じカード）
  decks: DeckTally[]; // 同じ8枚のデッキ
  archetypes: ArchReport[];
  noWinCon: { mine: DeckTally[]; opp: DeckTally[] }; // 勝ち筋カードがないデッキの内訳（勝敗はどちらもこの選手から見たもの）
  oppHard: { key: string; count: number }[]; // 全体できつかった相手カード
  byGameNo: { n: number; games: number; wins: number; decided: number; archs: Tally[]; cards: Tally[] }[]; // デュエル内の何戦目ごとの合計（勝敗・出した型・使ったカード）
  afterWin: Tally[]; // 勝った直後に出した型
  afterLoss: Tally[]; // 負けた直後に出した型
  decider: Tally[]; // 最終戦（1-1 / 2-2）で出した型
  winConByGame: { key: string; byN: number[]; total: number }[]; // 勝ち筋カードを何戦目に使ったか
  recent: PGame[];
};

export function report(games: PGame[]): PlayerReport {
  const decided = games.filter((g) => g.result).length;
  const wins = games.filter((g) => g.result === "win").length;
  const matchIds = [...new Set(games.map((g) => g.matchId))];
  let matchWins = 0;
  let matchLosses = 0;
  for (const id of matchIds) {
    const gs = games.filter((g) => g.matchId === id);
    const need = Math.ceil(gs[0].format / 2);
    if (gs.filter((g) => g.result === "win").length >= need) matchWins++;
    else if (gs.filter((g) => g.result === "loss").length >= need) matchLosses++;
  }

  const deckKey = (d: string[]) => d.map(baseKey).sort().join(",");
  const deckTally = (gs: PGame[], deckOf: (g: PGame) => string[]): DeckTally[] =>
    tally(gs, (g) => [deckKey(deckOf(g))]).map((t) => ({ ...t, deck: deckOf(gs.find((g) => deckKey(deckOf(g)) === t.key)!) }));
  const decks = deckTally(games.filter((g) => g.myDeck.length === 8), (g) => g.myDeck);
  const noWinCon = {
    mine: deckTally(games.filter((g) => g.myDeck.length && isFallbackArch(g.myArch)), (g) => g.myDeck),
    opp: deckTally(games.filter((g) => g.oppDeck.length && isFallbackArch(g.oppArch)), (g) => g.oppDeck),
  };

  const archs = tally(games.filter((g) => g.myDeck.length), (g) => [g.myArch]).map((t) => {
    const gs = games.filter((g) => g.myArch === t.key);
    return {
      ...t,
      hard: count(gs.flatMap((g) => g.hardCards.map(baseKey))),
      strong: count(gs.flatMap((g) => g.keyCards.map(baseKey))),
      vs: tally(gs.filter((g) => g.oppDeck.length), (g) => [g.oppArch]),
    };
  });

  const maxN = Math.max(0, ...games.map((g) => g.n));
  const byGameNo = Array.from({ length: maxN }, (_, i) => {
    const all = games.filter((g) => g.n === i + 1);
    const gs = all.filter((g) => g.myDeck.length);
    return {
      n: i + 1,
      games: all.length,
      wins: all.filter((g) => g.result === "win").length,
      decided: all.filter((g) => g.result).length,
      archs: tally(gs, (g) => [g.myArch]),
      cards: tally(gs, (g) => g.myDeck.map(baseKey)),
    };
  });

  const wcCount = new Map<string, number[]>();
  for (const g of games) {
    for (const k of new Set(g.myDeck.map(baseKey))) {
      if (!WIN_CONDITIONS.includes(k)) continue;
      const arr = wcCount.get(k) ?? Array.from({ length: 5 }, () => 0);
      if (g.n >= 1 && g.n <= 5) arr[g.n - 1]++;
      wcCount.set(k, arr);
    }
  }
  const winConByGame = [...wcCount.entries()]
    .map(([key, byN]) => ({ key, byN, total: byN.reduce((a, b) => a + b, 0) }))
    .sort((a, b) => b.total - a.total);

  const played = games.filter((g) => g.myDeck.length);
  return {
    games: games.length,
    played: played.length,
    matches: matchIds.length,
    matchWins,
    matchLosses,
    wins,
    decided,
    cards: tally(played, (g) => g.myDeck.map(baseKey)),
    decks,
    archetypes: archs,
    noWinCon,
    oppHard: count(games.flatMap((g) => g.hardCards.map(baseKey))),
    byGameNo,
    afterWin: tally(played.filter((g) => g.prevResult === "win"), (g) => [g.myArch]),
    afterLoss: tally(played.filter((g) => g.prevResult === "loss"), (g) => [g.myArch]),
    decider: tally(played.filter((g) => g.n === g.format && g.scoreBefore[0] === g.scoreBefore[1] && g.scoreBefore[0] * 2 === g.format - 1), (g) => [g.myArch]),
    winConByGame,
    recent: [...games].sort((a, b) => b.date.localeCompare(a.date) || b.n - a.n).slice(0, 30),
  };
}
