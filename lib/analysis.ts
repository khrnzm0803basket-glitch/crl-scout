import type { ApiBattle } from "./types";
import { keyFromApiCard, avgElixir, baseKey } from "./cards";
import { parseBattleTime } from "./crApi";

export type BattleRow = {
  time: string;
  type: string;
  result: "win" | "loss" | "draw";
  crowns: string;
  deck: string[];
  avgElixir: number | null;
  opponentName: string;
};

// カード使用率は通常・進化・ヒーローを同じカードとして数える
export type Analysis = {
  total: number;
  wins: number;
  winRate: number | null;
  cardUsage: { key: string; count: number; rate: number; winRate: number | null }[];
  battles: BattleRow[];
  types: string[];
};

/** 1対1の対戦だけを集計する。typeFilter が空なら全種類 */
export function analyze(log: ApiBattle[], typeFilter: string[] = []): Analysis {
  const oneVsOne = log.filter((b) => b.team?.length === 1 && b.opponent?.length === 1);
  const types = [...new Set(oneVsOne.map((b) => b.type))];
  const used = typeFilter.length ? oneVsOne.filter((b) => typeFilter.includes(b.type)) : oneVsOne;

  const battles: BattleRow[] = used.map((b) => {
    const me = b.team[0];
    const op = b.opponent[0];
    const deck = me.cards.map(keyFromApiCard);
    return {
      time: parseBattleTime(b.battleTime).toISOString(),
      type: b.type,
      result: me.crowns > op.crowns ? "win" : me.crowns < op.crowns ? "loss" : "draw",
      crowns: `${me.crowns}-${op.crowns}`,
      deck,
      avgElixir: avgElixir(deck),
      opponentName: op.name,
    };
  });

  const wins = battles.filter((b) => b.result === "win").length;
  const counts = new Map<string, { count: number; wins: number }>();
  for (const b of battles) {
    for (const k of b.deck.map(baseKey)) {
      const c = counts.get(k) ?? { count: 0, wins: 0 };
      c.count++;
      if (b.result === "win") c.wins++;
      counts.set(k, c);
    }
  }
  const cardUsage = [...counts.entries()]
    .map(([key, c]) => ({ key, count: c.count, rate: c.count / battles.length, winRate: c.count ? c.wins / c.count : null }))
    .sort((a, b) => b.count - a.count);

  return { total: battles.length, wins, winRate: battles.length ? wins / battles.length : null, cardUsage, battles, types };
}
