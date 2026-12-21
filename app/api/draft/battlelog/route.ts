// ドラフト補助用：選手の直近のバトルログ（公式API、最大25戦程度）から1対1の対戦デッキを返す
import { NextResponse } from "next/server";
import { normalizeTag } from "@/lib/store";
import { getBattlelog, isMock, loadCards, parseBattleTime } from "@/lib/crApi";
import { keyFromApiCard } from "@/lib/cards";

export const dynamic = "force-dynamic";

import type { ApiDeckRow } from "@/lib/draft";

// デッキを自分で選ばないモード（ドラフトチャレンジ、ミラー、ランダムなど）は除く
const SKIP_MODE = /draft|mirror|random|2v2|touchdown/i;

export async function GET(req: Request) {
  const sp = new URL(req.url).searchParams;
  const tag = normalizeTag(sp.get("tag") ?? "");
  if (!tag) return NextResponse.json({ error: "タグがありません" }, { status: 400 });
  try {
    await loadCards();
    const log = await getBattlelog(tag, sp.get("fresh") === "1");
    const rows: ApiDeckRow[] = log
      .filter((b) => b.team?.length === 1 && b.opponent?.length === 1 && b.team[0].cards?.length === 8)
      .filter((b) => !SKIP_MODE.test(b.gameMode?.name ?? ""))
      .map((b) => {
        const me = b.team[0];
        const op = b.opponent[0];
        return {
          battleTime: parseBattleTime(b.battleTime).toISOString(),
          type: b.type,
          mode: b.gameMode?.name ?? "",
          deck: me.cards.map(keyFromApiCard),
          win: me.crowns === op.crowns ? null : me.crowns > op.crowns,
        };
      });
    return NextResponse.json({ rows, mock: isMock });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
}
