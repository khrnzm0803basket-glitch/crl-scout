// 保存先：Upstash Redis（Vercelで追加すると KV_REST_API_URL / KV_REST_API_TOKEN が入る）があればそこへ、
// なければ data/db.json に保存する。
import { promises as fs } from "fs";
import path from "path";
import type { DB, Match } from "./types";

const FILE = process.env.DB_FILE ?? path.join(process.cwd(), "data", "db.json");

export function newId(): string {
  return Math.random().toString(36).slice(2, 10);
}

export function emptyMatch(): Match {
  return { id: newId(), opponentTag: null, noRepeatRule: true, games: [], startedAt: new Date().toISOString() };
}

const REDIS_URL = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const REDIS_TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const REDIS_KEY = "crl-scout:db";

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

let queue: Promise<unknown> = Promise.resolve();

export async function readDB(): Promise<DB> {
  const raw = await loadRaw();
  if (raw) return JSON.parse(raw) as DB;
  return { players: [], match: emptyMatch(), history: [], updatedAt: new Date().toISOString() };
}

/** 読み込み→変更→保存を直列に行う */
export function updateDB<T>(fn: (db: DB) => T | Promise<T>): Promise<T> {
  const run = queue.then(async () => {
    const db = await readDB();
    const out = await fn(db);
    db.updatedAt = new Date().toISOString();
    await saveRaw(JSON.stringify(db));
    return out;
  });
  queue = run.catch(() => undefined);
  return run;
}

export function normalizeTag(raw: string): string {
  return raw.trim().toUpperCase().replace(/^#/, "").replace(/O/g, "0");
}
