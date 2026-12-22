// ドラフト補助の計算。デッキは通常・進化・ヒーローを同じカードとして扱う
import { baseKey } from "./cards";
import { duplicateMatchIds } from "./dupes";

// 選手データ（lib/records.ts の RecordMatch）のうち、ドラフト補助が使う部分
export type DraftGame = { ourDeck: string[]; oppDeck: string[]; result: "win" | "loss" | null; battleTime?: string; hardCards?: string[] };
/** 公式APIのバトルログから取った1戦分（その選手から見た勝敗） */
export type ApiDeckRow = { battleTime: string; type: string; mode: string; deck: string[]; win: boolean | null };
export type DraftMatch = {
  id: string;
  kind: "practice" | "tournament";
  date: string;
  format: 3 | 5;
  ourTag: string;
  oppTag: string;
  status?: "live" | "done"; // live = 試合中
  updatedAt?: string;
  games: DraftGame[];
};
export type KindFilter = "all" | "practice" | "tournament";
/** records: 保存した記録だけ / both: 記録＋APIの直近の対戦 / api: APIだけ */
export type SourceFilter = "records" | "both" | "api";

export type DeckGroup = {
  id: string; // 8枚のカード（通常版）を並べた文字列
  deck: string[]; // 表示用（最後に使ったときの進化・ヒーローの付き方）
  count: number;
  apiCount: number; // count のうち、APIのバトルログから数えた回数
  wins: number;
  decided: number; // count のうち、勝敗が分かっている回数（勝敗待ちの試合は勝率に入れない）
  lastDate: string;
};
export type CardRate = { key: string; count: number; decided: number; rate: number; winRate: number | null };
export type Usage = { total: number; apiTotal: number; wins: number; decided: number; cards: CardRate[]; decks: DeckGroup[] };

/**
 * 保存した記録から、ある選手の採用率を出す。
 * 担当選手として出たマッチは ourDeck、相手として出たマッチは oppDeck を数え、勝敗はその選手から見たもの。
 * apiRows を渡すと、公式APIのバトルログのデッキも数える（記録に取り込み済みの対戦は二重に数えない）。
 */
export function playerUsage(
  matches: DraftMatch[],
  tag: string,
  kind: KindFilter = "all",
  excludeMatchId?: string,
  apiRows: ApiDeckRow[] = [],
  source: SourceFilter = "records",
): Usage {
  const rows: { deck: string[]; win: boolean | null; date: string; api?: boolean }[] = [];
  // APIのデッキは2人の組が分からないので、その選手の記録の時刻と2分以内なら取り込み済みとみなす
  const recordedMs: number[] = [];
  for (const m of matches) {
    if (m.ourTag === tag || m.oppTag === tag) m.games.forEach((g) => g.battleTime && recordedMs.push(Date.parse(g.battleTime)));
  }
  const recorded = { has: (t: string) => recordedMs.some((x) => Math.abs(x - Date.parse(t)) <= 2 * 60_000) };
  const dup = duplicateMatchIds(matches);
  for (const m of source === "api" ? [] : matches) {
    if (dup.has(m.id)) continue;
    if (m.id === excludeMatchId || (kind !== "all" && m.kind !== kind)) continue;
    const asOur = m.ourTag === tag;
    const asOpp = m.oppTag === tag;
    if (!asOur && !asOpp) continue;
    for (const g of m.games) {
      const deck = asOur ? g.ourDeck : g.oppDeck;
      if (!deck?.length) continue;
      rows.push({ deck, win: g.result ? (g.result === "win") === asOur : null, date: m.date });
    }
  }
  if (source !== "records") {
    for (const r of apiRows) {
      if (recorded.has(r.battleTime) || !r.deck?.length) continue;
      rows.push({ deck: r.deck, win: r.win, date: r.battleTime.slice(0, 10), api: true });
    }
  }
  const cardMap = new Map<string, { count: number; wins: number; decided: number }>();
  const deckMap = new Map<string, DeckGroup>();
  for (const r of rows) {
    for (const k of new Set(r.deck.map(baseKey))) {
      const c = cardMap.get(k) ?? { count: 0, wins: 0, decided: 0 };
      c.count++;
      if (r.win !== null) c.decided++;
      if (r.win) c.wins++;
      cardMap.set(k, c);
    }
    if (r.deck.length !== 8) continue;
    const id = r.deck.map(baseKey).sort().join(",");
    const g = deckMap.get(id);
    if (g) {
      g.count++;
      if (r.api) g.apiCount++;
      if (r.win !== null) g.decided++;
      if (r.win) g.wins++;
      if (r.date >= g.lastDate) {
        g.lastDate = r.date;
        g.deck = r.deck;
      }
    } else deckMap.set(id, { id, deck: r.deck, count: 1, apiCount: r.api ? 1 : 0, wins: r.win ? 1 : 0, decided: r.win !== null ? 1 : 0, lastDate: r.date });
  }
  const total = rows.length;
  return {
    total,
    apiTotal: rows.filter((r) => r.api).length,
    wins: rows.filter((r) => r.win).length,
    decided: rows.filter((r) => r.win !== null).length,
    cards: [...cardMap.entries()]
      .map(([key, c]) => ({ key, count: c.count, decided: c.decided, rate: c.count / total, winRate: c.decided ? c.wins / c.decided : null }))
      .sort((a, b) => b.count - a.count),
    decks: [...deckMap.values()].sort((a, b) => b.count - a.count || b.lastDate.localeCompare(a.lastDate)),
  };
}

/** マッチ内で両者がすでに使ったカード（通常版のkey） */
export function usedInMatch(m: DraftMatch | undefined): { our: Set<string>; opp: Set<string> } {
  const games = m?.games ?? [];
  return {
    our: new Set(games.flatMap((g) => (g.ourDeck ?? []).map(baseKey))),
    opp: new Set(games.flatMap((g) => (g.oppDeck ?? []).map(baseKey))),
  };
}

/** デッキの中で、すでに使ったカード（通常版のkey） */
export function conflicts(deck: string[], used: Set<string>): string[] {
  return deck.map(baseKey).filter((k) => used.has(k));
}

export type Combo = { decks: DeckGroup[]; total: number };

/**
 * 使用済みカードを含まず、互いにカードが被らないデッキの組み合わせを探す。
 * size 個そろう組み合わせを、使用回数の合計が多い順に返す。
 */
export function findCombos(groups: DeckGroup[], used: Set<string>, size: number, limit = 5): Combo[] {
  if (size <= 0) return [];
  const usable = groups.filter((g) => conflicts(g.deck, used).length === 0).slice(0, 25);
  const sets = usable.map((g) => new Set(g.deck.map(baseKey)));
  const out: Combo[] = [];
  const pick: number[] = [];
  const taken = new Set<string>();
  let steps = 0;
  const dfs = (start: number) => {
    if (++steps > 200_000) return;
    if (pick.length === size) {
      const decks = pick.map((i) => usable[i]);
      out.push({ decks, total: decks.reduce((a, d) => a + d.count, 0) });
      return;
    }
    for (let i = start; i < usable.length; i++) {
      if ([...sets[i]].some((k) => taken.has(k))) continue;
      pick.push(i);
      sets[i].forEach((k) => taken.add(k));
      dfs(i + 1);
      sets[i].forEach((k) => taken.delete(k));
      pick.pop();
    }
  };
  dfs(0);
  return out.sort((a, b) => b.total - a.total).slice(0, limit);
}

/**
 * 最初に開くマッチ。試合中のマッチか、2-0 などで先に終わって試合が残っているマッチのうち、最後に更新したもの（なければ最新）。
 * matches は更新の新しい順に渡す。
 */
export function defaultMatch(matches: DraftMatch[]): DraftMatch | undefined {
  return matches.find((m) => m.status === "live" || (m.games.length > 0 && m.games.length < m.format)) ?? matches[0];
}

/** 保存した記録に出てくる選手ごとのデッキ（exceptTag の選手は除く）。poolDecks に渡す形 */
export function recordedRows(matches: DraftMatch[], exceptTag: string): Record<string, ApiDeckRow[]> {
  const out: Record<string, ApiDeckRow[]> = {};
  const add = (tag: string, m: DraftMatch, deck: string[] | undefined, win: boolean | null, t?: string) => {
    if (tag !== exceptTag && deck?.length === 8) (out[tag] ??= []).push({ battleTime: t ?? m.date, type: "", mode: "", deck, win });
  };
  const dup = duplicateMatchIds(matches);
  for (const m of matches) {
    if (dup.has(m.id)) continue;
    for (const g of m.games) {
      add(m.ourTag, m, g.ourDeck, g.result === null ? null : g.result === "win", g.battleTime);
      add(m.oppTag, m, g.oppDeck, g.result === null ? null : g.result === "loss", g.battleTime);
    }
  }
  return out;
}

export type PoolDeck = DeckGroup & { players: string[] };

/** 複数の選手（プロ選手など）のバトルログのデッキをまとめ、使った人数・回数の多い順に返す */
export function poolDecks(rowsByTag: Record<string, ApiDeckRow[]>): PoolDeck[] {
  const map = new Map<string, PoolDeck>();
  for (const [tag, rows] of Object.entries(rowsByTag)) {
    for (const r of rows) {
      if (r.deck?.length !== 8) continue;
      const id = r.deck.map(baseKey).sort().join(",");
      const date = r.battleTime.slice(0, 10);
      const g = map.get(id);
      if (g) {
        g.count++;
        g.apiCount++;
        if (r.win !== null) g.decided++;
        if (r.win) g.wins++;
        if (!g.players.includes(tag)) g.players.push(tag);
        if (date >= g.lastDate) {
          g.lastDate = date;
          g.deck = r.deck;
        }
      } else map.set(id, { id, deck: r.deck, count: 1, apiCount: 1, wins: r.win ? 1 : 0, decided: r.win !== null ? 1 : 0, lastDate: date, players: [tag] });
    }
  }
  return [...map.values()].sort(
    (a, b) => b.players.length - a.players.length || b.count - a.count || b.lastDate.localeCompare(a.lastDate),
  );
}
