import { NextResponse } from "next/server";
import { readDB } from "@/lib/store";
import { isMock } from "@/lib/crApi";

export const dynamic = "force-dynamic";

export async function GET() {
  const db = await readDB();
  return NextResponse.json({ ...db, mock: isMock });
}
