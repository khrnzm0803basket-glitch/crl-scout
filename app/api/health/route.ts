// 設定の確認用：保存先とAPIキーが有効かを返す（値そのものは返さない）
import { NextResponse } from "next/server";
import { isMock } from "@/lib/crApi";

export const dynamic = "force-dynamic";

export async function GET() {
  const redis = Boolean((process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL) && (process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN));
  return NextResponse.json({
    storage: redis ? "redis" : "file",
    crApi: isMock ? "sample" : "official",
    password: Boolean(process.env.APP_PASSWORD),
  });
}
