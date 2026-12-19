// 試合後、相手のバトルログから該当の試合を探して、デッキと結果を補完する
import { NextResponse } from "next/server";
import { readDB, updateDB } from "@/lib/store";
import { getBattlelog, loadCards, parseBattleTime } from "@/lib/crApi";
import { keyFromApiCard } from "@/lib/cards";

export async function POST(req: Request) {
  const { gameId } = (await req.json()) as { gameId: string };
  const snap = await readDB();
  const tag = snap.match.opponentTag;
  const game = snap.match.games.find((g) => g.id === gameId);
  if (!tag || !game) return NextResponse.json({ error: "対戦相手か試合が見つかりません" }, { status: 400 });

  let log;
  try {
    await loadCards();
    log = await getBattlelog(tag, true);
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
  // 入力した時刻の15分前以降で、最も古い1対1の対戦を該当試合とみなす（推測のロジック）
  const since = new Date(game.createdAt).getTime() - 15 * 60_000;
  const usedTimes = new Set(snap.match.games.filter((g) => g.id !== gameId && g.source === "api").map((g) => g.createdAt));
  const candidates = log
    .filter((b) => b.team.length === 1 && b.opponent.length === 1)
    .map((b) => ({ b, t: parseBattleTime(b.battleTime).getTime() }))
    .filter(({ t }) => t >= since && !usedTimes.has(new Date(t).toISOString()))
    .sort((a, b) => a.t - b.t);
  if (!candidates.length) return NextResponse.json({ error: "まだAPIに試合が出ていません。少し待ってから再度お試しください" }, { status: 404 });

  const { b, t } = candidates[0];
  const opp = b.team[0]; // バトルログは相手本人のもの。team側が相手
  const ours = b.opponent[0];
  const db = await updateDB((db) => {
    const g = db.match.games.find((g) => g.id === gameId);
    if (g) {
      g.deck = opp.cards.map(keyFromApiCard);
      g.oppCrowns = opp.crowns;
      g.ourCrowns = ours.crowns;
      g.result = ours.crowns > opp.crowns ? "win" : ours.crowns < opp.crowns ? "loss" : null;
      g.source = "api";
      g.createdAt = new Date(t).toISOString();
    }
    return db;
  });
  return NextResponse.json(db.match);
}
