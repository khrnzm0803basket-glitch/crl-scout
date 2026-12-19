import { NextResponse } from "next/server";
import { emptyMatch, newId, normalizeTag, updateDB } from "@/lib/store";
import type { GameResult } from "@/lib/types";

type Body =
  | { action: "setOpponent"; tag: string | null }
  | { action: "setRule"; noRepeatRule: boolean }
  | { action: "addGame"; deck: string[]; result: GameResult; ourCrowns?: number; oppCrowns?: number }
  | { action: "updateGame"; id: string; deck?: string[]; result?: GameResult; ourCrowns?: number; oppCrowns?: number }
  | { action: "deleteGame"; id: string }
  | { action: "newMatch" };

export async function POST(req: Request) {
  const body = (await req.json()) as Body;
  const db = await updateDB((db) => {
    const m = db.match;
    switch (body.action) {
      case "setOpponent":
        m.opponentTag = body.tag ? normalizeTag(body.tag) : null;
        break;
      case "setRule":
        m.noRepeatRule = body.noRepeatRule;
        break;
      case "addGame":
        m.games.push({
          id: newId(),
          deck: body.deck.slice(0, 8),
          result: body.result ?? null,
          ourCrowns: body.ourCrowns,
          oppCrowns: body.oppCrowns,
          createdAt: new Date().toISOString(),
          source: "manual",
        });
        break;
      case "updateGame": {
        const g = m.games.find((g) => g.id === body.id);
        if (g) {
          if (body.deck) g.deck = body.deck.slice(0, 8);
          if (body.result !== undefined) g.result = body.result;
          if (body.ourCrowns !== undefined) g.ourCrowns = body.ourCrowns;
          if (body.oppCrowns !== undefined) g.oppCrowns = body.oppCrowns;
        }
        break;
      }
      case "deleteGame":
        m.games = m.games.filter((g) => g.id !== body.id);
        break;
      case "newMatch":
        if (m.games.length) db.history.unshift(m);
        db.match = { ...emptyMatch(), noRepeatRule: m.noRepeatRule };
        break;
    }
    return db;
  });
  return NextResponse.json(db.match);
}
