// 記録データの保存先。相手情報ツール（lib/store.ts の crl-scout:db）とは別のキー・ファイルを使う。
import { promises as fs } from "fs";
import path from "path";
import type { RecordsDB } from "./records";

const FILE = process.env.RECORDS_FILE ?? path.join(process.cwd(), "data", "records.json");
const REDIS_URL = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const REDIS_TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const REDIS_KEY = "crl-scout:records";

async function redis(cmd: string[]): Promise<unknown> {
  const res = await fetch(REDIS_URL!, {
    method: "POST",
    headers: { Authorization: `Bearer ${REDIS_TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify(cmd),
    cache: "no-store",
  });
  const j = (await res.json()) as { result?: unknown; error?: string };
  if (!res.ok || j.error) throw new Error(`データベースエラー: ${j.error ?? res.status}`);
  return j.result;
}

async function loadRaw(): Promise<string | null> {
  if (REDIS_URL && REDIS_TOKEN) return (await redis(["GET", REDIS_KEY])) as string | null;
  try {
    return await fs.readFile(FILE, "utf8");
  } catch {
    return null;
  }
}

async function saveRaw(json: string): Promise<void> {
  if (REDIS_URL && REDIS_TOKEN) {
    await redis(["SET", REDIS_KEY, json]);
    return;
  }
  await fs.mkdir(path.dirname(FILE), { recursive: true });
  const tmp = FILE + ".tmp";
  await fs.writeFile(tmp, json);
  await fs.rename(tmp, FILE);
}

export async function readRecords(): Promise<RecordsDB> {
  const raw = await loadRaw();
  if (raw) return JSON.parse(raw) as RecordsDB;
  return { players: [], matches: [], updatedAt: new Date().toISOString() };
}

let queue: Promise<unknown> = Promise.resolve();

/** 読み込み→変更→保存を直列に行う */
export function updateRecords<T>(fn: (db: RecordsDB) => T | Promise<T>): Promise<T> {
  const run = queue.then(async () => {
    const db = await readRecords();
    const out = await fn(db);
    db.updatedAt = new Date().toISOString();
    await saveRaw(JSON.stringify(db));
    return out;
  });
  queue = run.catch(() => undefined);
  return run;
}
