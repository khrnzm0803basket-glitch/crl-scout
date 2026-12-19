import { NextResponse } from "next/server";
import { normalizeTag, updateDB } from "@/lib/store";
import { getPlayer } from "@/lib/crApi";

export async function POST(req: Request) {
  const body = (await req.json()) as { tag?: string; team?: string };
  const tag = normalizeTag(body.tag ?? "");
  if (!/^[0289PYLQGRJCUV]{3,12}$/.test(tag)) return NextResponse.json({ error: "タグの形式が正しくありません（使える文字は 0289PYLQGRJCUV）" }, { status: 400 });
  let name: string | undefined;
  let team = body.team?.trim() || undefined;
  try {
    const p = await getPlayer(tag);
    name = p.name;
    team ??= p.clan?.name;
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
  const db = await updateDB((db) => {
    const existing = db.players.find((p) => p.tag === tag);
    if (existing) Object.assign(existing, { name, team });
    else db.players.push({ tag, name, team, addedAt: new Date().toISOString() });
    return db;
  });
  return NextResponse.json(db.players);
}

export async function DELETE(req: Request) {
  const tag = normalizeTag(new URL(req.url).searchParams.get("tag") ?? "");
  const db = await updateDB((db) => {
    db.players = db.players.filter((p) => p.tag !== tag);
    return db;
  });
  return NextResponse.json(db.players);
}
