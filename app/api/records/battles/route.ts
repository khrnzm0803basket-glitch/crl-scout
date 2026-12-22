// 選手のバトルログから1対1の対戦を取り、同じ相手と続けて行った試合をまとめ、3試合ごとに1デュエルに区切って返す（練習の取り込み用）
import { NextResponse } from "next/server";
import { readRecords } from "@/lib/recordStore";
import { normalizeTag } from "@/lib/store";
import { getBattlelog, loadCards, parseBattleTime } from "@/lib/crApi";
import { keyFromApiCard } from "@/lib/cards";
import { splitDuels } from "@/lib/duels";
import { battleIndex } from "@/lib/dupes";

export const dynamic = "force-dynamic";

export type ImportBattle = {
  battleTime: string;
  type: string;
  oppTag: string;
  oppName: string;
  ourDeck: string[];
  oppDeck: string[];
  ourCrowns: number;
  oppCrowns: number;
  imported: boolean;
  excluded: boolean; // リマッチなどで数えない（手で外した）
  duelStart: boolean; // 手でここからデュエルを区切った
};
/** 同じ相手と続けて戦ったひとまとまり。練習は3試合ごとに1デュエル（BO3）として区切る */
export type ImportGroup = { oppTag: string; oppName: string; battles: ImportBattle[]; duels: ImportBattle[][] };

const GAMES_PER_DUEL = 3;

const GAP_MS = 30 * 60_000; // 同じ相手との試合がこの間隔以内なら同じマッチとみなす（推測）

export async function GET(req: Request) {
  const sp = new URL(req.url).searchParams;
  const tag = normalizeTag(sp.get("tag") ?? "");
  const types = (sp.get("types") ?? "clanMate,friendly").split(",").filter(Boolean);
  let log;
  try {
    await loadCards();
    log = await getBattlelog(tag, true);
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
  const db = await readRecords();
  const player = db.players.find((p) => p.tag === tag);
  const excluded = new Set(player?.excludedBattles ?? []);
  const starts = new Set(player?.duelStarts ?? []);
  // 相手側の選手で取り込んだ試合も、2人の組と時刻で照合して取り込み済みとみなす
  const used = battleIndex();
  for (const m of db.matches) if (m.ourTag === tag || m.oppTag === tag) for (const g of m.games) if (g.battleTime) used.add(m.ourTag, m.oppTag, g.battleTime);

  const battles: ImportBattle[] = log
    .filter((b) => b.team?.length === 1 && b.opponent?.length === 1 && (types.length === 0 || types.includes(b.type)))
    .map((b) => {
      const me = b.team[0];
      const op = b.opponent[0];
      const t = parseBattleTime(b.battleTime).toISOString();
      return {
        battleTime: t,
        type: b.type,
        oppTag: normalizeTag(op.tag),
        oppName: op.name,
        ourDeck: me.cards.map(keyFromApiCard),
        oppDeck: op.cards.map(keyFromApiCard),
        ourCrowns: me.crowns,
        oppCrowns: op.crowns,
        imported: used.has(tag, normalizeTag(op.tag), t),
        excluded: excluded.has(t),
        duelStart: starts.has(t),
      };
    })
    .sort((a, b) => a.battleTime.localeCompare(b.battleTime));

  const groups: ImportGroup[] = [];
  for (const b of battles) {
    const last = groups.at(-1);
    const prev = last?.battles.at(-1);
    if (last && prev && last.oppTag === b.oppTag && Date.parse(b.battleTime) - Date.parse(prev.battleTime) <= GAP_MS) last.battles.push(b);
    else groups.push({ oppTag: b.oppTag, oppName: b.oppName, battles: [b], duels: [] });
  }
  for (const g of groups) g.duels = splitDuels(g.battles, GAMES_PER_DUEL);
  groups.reverse(); // 新しい順
  return NextResponse.json({ groups });
}
