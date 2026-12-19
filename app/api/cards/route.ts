import { NextResponse } from "next/server";
import { loadCards } from "@/lib/crApi";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(await loadCards());
}
