// 記録データ（選手・マッチ・1戦ごとのデッキ）の読み書き。ドラフト補助も GET を読む。
import { NextResponse } from "next/server";
import { readRecords, updateRecords } from "@/lib/recordStore";
import { newId, normalizeTag } from "@/lib/store";
import { getPlayer, isMock } from "@/lib/crApi";
import { battleIndex } from "@/lib/dupes";
import type { MatchKind, PlayerSide, RecordGame, RecordMatch, RecordsDB } from "@/lib/records";

export const dynamic = "force-dynamic";

export async function GET() {
  const db = await readRecords();
  return NextResponse.json({ ...db, mock: isMock });
}

type Body = { action: string; [k: string]: unknown };

const TAG_RE = /^[0289PYLQGRJCUV]{3,12}$/;
const bad = (error: string) => NextResponse.json({ error }, { status: 400 });

function cleanDeck(x: unknown): string[] {
  if (!Array.isArray(x)) return [];
  return [...new Set(x.filter((k): k is string => typeof k === "string" && k.length > 0))].slice(0, 8);
}
function cleanCards(x: unknown): string[] | undefined {
  if (!Array.isArray(x)) return undefined;
  return [...new Set(x.filter((k): k is string => typeof k === "string" && k.length > 0))];
}
function cleanResult(x: unknown): RecordGame["result"] {
  return x === "win" || x === "loss" ? x : null;
}
function cleanGame(n: number, g: Record<string, unknown>, prev?: RecordGame): RecordGame {
  const has = (k: string) => Object.prototype.hasOwnProperty.call(g, k);
  return {
    n,
    ourDeck: has("ourDeck") ? cleanDeck(g.ourDeck) : prev?.ourDeck ?? [],
    oppDeck: has("oppDeck") ? cleanDeck(g.oppDeck) : prev?.oppDeck ?? [],
    result: has("result") ? cleanResult(g.result) : prev?.result ?? null,
    ourCrowns: has("ourCrowns") ? (typeof g.ourCrowns === "number" ? g.ourCrowns : undefined) : prev?.ourCrowns,
    oppCrowns: has("oppCrowns") ? (typeof g.oppCrowns === "number" ? g.oppCrowns : undefined) : prev?.oppCrowns,
    hardCards: has("hardCards") ? cleanCards(g.hardCards) : prev?.hardCards,
    keyCards: has("keyCards") ? cleanCards(g.keyCards) : prev?.keyCards,
    memo: has("memo") ? (typeof g.memo === "string" && g.memo.trim() ? g.memo.trim().slice(0, 500) : undefined) : prev?.memo,
    source: g.source === "api" ? "api" : prev?.source ?? "manual",
    battleTime: has("battleTime") ? (typeof g.battleTime === "string" ? g.battleTime : undefined) : prev?.battleTime,
  };
}

function findMatch(db: RecordsDB, id: unknown): RecordMatch {
  const m = db.matches.find((x) => x.id === id);
  if (!m) throw new Error("マッチが見つかりません");
  return m;
}
const touch = (m: RecordMatch) => (m.updatedAt = new Date().toISOString());

export async function POST(req: Request) {
  const body = (await req.json()) as Body;
  try {
    switch (body.action) {
      case "addPlayer": {
        const tag = normalizeTag(String(body.tag ?? ""));
        if (!TAG_RE.test(tag)) return bad("タグの形式が正しくありません（使える文字は 0289PYLQGRJCUV）");
        const side: PlayerSide = body.side === "own" || body.side === "pro" ? body.side : "opponent";
        let name = typeof body.name === "string" && body.name.trim() ? body.name.trim() : undefined;
        let team = typeof body.team === "string" && body.team.trim() ? body.team.trim() : undefined;
        try {
          const p = await getPlayer(tag);
          name ??= p.name;
          team ??= p.clan?.name;
        } catch {
          // 名前が取れなくても登録はする
        }
        const db = await updateRecords((db) => {
          const ex = db.players.find((p) => p.tag === tag);
          if (ex) Object.assign(ex, { side, name: name ?? ex.name, team: team ?? ex.team });
          else db.players.push({ tag, name, team, side, addedAt: new Date().toISOString() });
          return db;
        });
        return NextResponse.json(db);
      }
      case "removePlayer": {
        const tag = normalizeTag(String(body.tag ?? ""));
        return NextResponse.json(await updateRecords((db) => ((db.players = db.players.filter((p) => p.tag !== tag)), db)));
      }
      case "createMatch": {
        const ourTag = normalizeTag(String(body.ourTag ?? ""));
        const oppTag = normalizeTag(String(body.oppTag ?? ""));
        if (!TAG_RE.test(ourTag) || !TAG_RE.test(oppTag)) return bad("選手を選んでください");
        const kind: MatchKind = body.kind === "tournament" ? "tournament" : "practice";
        const now = new Date().toISOString();
        const games = Array.isArray(body.games) ? (body.games as Record<string, unknown>[]).map((g, i) => cleanGame(i + 1, g)) : [];
        const m: RecordMatch = {
          id: newId(),
          kind,
          event: typeof body.event === "string" && body.event.trim() ? body.event.trim() : undefined,
          round: typeof body.round === "string" && body.round.trim() ? body.round.trim() : undefined,
          date: typeof body.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.date) ? body.date : now.slice(0, 10),
          format: body.format === 5 ? 5 : 3,
          ourTag,
          oppTag,
          games,
          status: body.status === "done" ? "done" : "live",
          createdAt: now,
          updatedAt: now,
        };
        const db = await updateRecords((db) => {
          // すでに記録した対戦（相手側の選手で取り込んだものも含む）は入れない
          if (m.games.some((g) => g.battleTime)) {
            const idx = battleIndex();
            for (const x of db.matches) for (const g of x.games) if (g.battleTime) idx.add(x.ourTag, x.oppTag, g.battleTime);
            m.games = m.games.filter((g) => !g.battleTime || !idx.has(ourTag, oppTag, g.battleTime)).map((g, i) => ({ ...g, n: i + 1 }));
            if (m.games.length === 0) throw new Error("この試合はすでに取り込み済みです");
          }
          if (m.status === "live") for (const x of db.matches) if (x.status === "live" && x.ourTag === ourTag) x.status = "done";
          db.matches.push(m);
          return db;
        });
        return NextResponse.json({ ...db, created: m.id });
      }
      case "updateMatch": {
        const db = await updateRecords((db) => {
          const m = findMatch(db, body.id);
          if (body.kind === "practice" || body.kind === "tournament") m.kind = body.kind;
          if (typeof body.event === "string") m.event = body.event.trim() || undefined;
          if (typeof body.round === "string") m.round = body.round.trim() || undefined;
          if (typeof body.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.date)) m.date = body.date;
          if (body.format === 3 || body.format === 5) m.format = body.format;
          if (body.status === "live" || body.status === "done") m.status = body.status;
          touch(m);
          return db;
        });
        return NextResponse.json(db);
      }
      case "deleteMatch":
        return NextResponse.json(await updateRecords((db) => ((db.matches = db.matches.filter((m) => m.id !== body.id)), db)));
      case "setGame": {
        // n を省略すると次の試合として追加。指定するとその試合を上書き（渡した項目だけ）
        const db = await updateRecords((db) => {
          const m = findMatch(db, body.matchId);
          const g = (body.game ?? {}) as Record<string, unknown>;
          const n = typeof body.n === "number" ? body.n : m.games.length + 1;
          if (n < 1 || n > m.format || n > m.games.length + 1) throw new Error("試合番号が正しくありません");
          const prev = m.games[n - 1];
          m.games[n - 1] = cleanGame(n, g, prev);
          touch(m);
          return db;
        });
        return NextResponse.json(db);
      }
      case "markBattle": {
        // 練習の取り込みで、試合を外す / ここからデュエルを区切る
        const tag = normalizeTag(String(body.tag ?? ""));
        const t = String(body.battleTime ?? "");
        const db = await updateRecords((db) => {
          const p = db.players.find((x) => x.tag === tag);
          if (!p) throw new Error("選手が見つかりません");
          const toggle = (xs: string[] | undefined, on: unknown) => {
            const set = new Set(xs ?? []);
            if (on) set.add(t);
            else set.delete(t);
            return [...set];
          };
          if (typeof body.excluded === "boolean") p.excludedBattles = toggle(p.excludedBattles, body.excluded);
          if (typeof body.duelStart === "boolean") p.duelStarts = toggle(p.duelStarts, body.duelStart);
          return db;
        });
        return NextResponse.json(db);
      }
      case "moveGame": {
        // 同じマッチの中で1つ前 / 後ろと入れ替える
        const db = await updateRecords((db) => {
          const m = findMatch(db, body.matchId);
          const games = [...m.games].sort((a, b) => a.n - b.n);
          const i = games.findIndex((g) => g.n === body.n);
          const j = i + (body.dir === -1 ? -1 : 1);
          if (i < 0 || j < 0 || j >= games.length) throw new Error("これ以上動かせません");
          [games[i], games[j]] = [games[j], games[i]];
          m.games = games.map((g, k) => ({ ...g, n: k + 1 }));
          touch(m);
          return db;
        });
        return NextResponse.json(db);
      }
      case "moveGameTo": {
        // 別のマッチへ移す（移した先では時刻順、なければ最後に入れる）。元のマッチが空になったら消す
        const db = await updateRecords((db) => {
          const from = findMatch(db, body.matchId);
          const to = findMatch(db, body.toMatchId);
          if (from.id === to.id) throw new Error("同じマッチです");
          const g = from.games.find((x) => x.n === body.n);
          if (!g) throw new Error("試合が見つかりません");
          if (to.games.length >= to.format) throw new Error(`移す先はもうBO${to.format}の試合数に達しています`);
          from.games = from.games.filter((x) => x !== g).sort((a, b) => a.n - b.n).map((x, k) => ({ ...x, n: k + 1 }));
          const list = [...to.games].sort((a, b) => a.n - b.n);
          let at = list.length;
          if (g.battleTime) {
            const k = list.findIndex((x) => x.battleTime && x.battleTime > g.battleTime!);
            if (k >= 0) at = k;
          }
          list.splice(at, 0, g);
          to.games = list.map((x, k) => ({ ...x, n: k + 1 }));
          touch(to);
          touch(from);
          if (from.games.length === 0) db.matches = db.matches.filter((x) => x.id !== from.id);
          return db;
        });
        return NextResponse.json(db);
      }
      case "deleteGame": {
        const db = await updateRecords((db) => {
          const m = findMatch(db, body.matchId);
          m.games = m.games.filter((g) => g.n !== body.n).map((g, i) => ({ ...g, n: i + 1 }));
          touch(m);
          return db;
        });
        return NextResponse.json(db);
      }
      default:
        return bad("不明な操作です");
    }
  } catch (e) {
    return bad((e as Error).message);
  }
}
