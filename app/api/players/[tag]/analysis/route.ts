import { NextResponse } from "next/server";
import { normalizeTag } from "@/lib/store";
import { getBattlelog, loadCards } from "@/lib/crApi";
import { analyze } from "@/lib/analysis";

export const dynamic = "force-dynamic";

export async function GET(req: Request, ctx: { params: Promise<{ tag: string }> }) {
  const { tag: raw } = await ctx.params;
  const tag = normalizeTag(decodeURIComponent(raw));
  const url = new URL(req.url);
  const types = (url.searchParams.get("types") ?? "").split(",").filter(Boolean);
  try {
    await loadCards();
    const log = await getBattlelog(tag, url.searchParams.get("fresh") === "1");
    return NextResponse.json(analyze(log, types));
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
}
