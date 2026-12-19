// 試合後、記録の主役（ourTag）のバトルログから相手（oppTag）との対戦を探して、デッキとクラウンを補完する
import { NextResponse } from "next/server";
import { readRecords, updateRecords } from "@/lib/recordStore";
import { normalizeTag } from "@/lib/store";
import { getBattlelog, loadCards, parseBattleTime } from "@/lib/crApi";
import { keyFromApiCard } from "@/lib/cards";

export async function POST(req: Request) {
  const { matchId, n } = (await req.json()) as { matchId: string; n: number };
  const snap = await readRecords();
  const m = snap.matches.find((x) => x.id === matchId);
  const g = m?.games.find((x) => x.n === n);
  if (!m || !g) return NextResponse.json({ error: "マッチか試合が見つかりません" }, { status: 400 });

  let log;
  try {
    await loadCards();
    log = await getBattlelog(m.ourTag, true);
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
  // マッチを作った時刻の15分前以降で、まだ使っていない相手との対戦のうち最も古いものを当てる
  const since = Date.parse(m.createdAt) - 15 * 60_000;
  const used = new Set(m.games.filter((x) => x.n !== n).map((x) => x.battleTime).filter(Boolean));
  const cand = log
    .filter((b) => b.team?.length === 1 && b.opponent?.length === 1 && normalizeTag(b.opponent[0].tag) === m.oppTag)
    .map((b) => ({ b, t: parseBattleTime(b.battleTime).toISOString() }))
    .filter(({ t }) => Date.parse(t) >= since && !used.has(t))
    .sort((a, b) => a.t.localeCompare(b.t));
  if (!cand.length) return NextResponse.json({ error: "まだAPIに試合が出ていません。少し待ってから再度お試しください" }, { status: 404 });

  const { b, t } = cand[0];
  const me = b.team[0];
  const op = b.opponent[0];
  const db = await updateRecords((db) => {
    const mm = db.matches.find((x) => x.id === matchId);
    const gg = mm?.games.find((x) => x.n === n);
    if (mm && gg) {
      gg.ourDeck = me.cards.map(keyFromApiCard);
      gg.oppDeck = op.cards.map(keyFromApiCard);
      gg.ourCrowns = me.crowns;
      gg.oppCrowns = op.crowns;
      gg.result = me.crowns > op.crowns ? "win" : me.crowns < op.crowns ? "loss" : gg.result;
      gg.source = "api";
      gg.battleTime = t;
      mm.updatedAt = new Date().toISOString();
    }
    return db;
  });
  return NextResponse.json(db);
}
