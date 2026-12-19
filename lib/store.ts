// 試作用の保存先：data/db.json に保存する。
// ネット公開時は、ホスティング先のデータベースに差し替える（この関数群だけ直せばよい）。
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

let queue: Promise<unknown> = Promise.resolve();

export async function readDB(): Promise<DB> {
  try {
    return JSON.parse(await fs.readFile(FILE, "utf8")) as DB;
  } catch {
    return { players: [], match: emptyMatch(), history: [], updatedAt: new Date().toISOString() };
  }
}

/** 読み込み→変更→保存を直列に行う */
export function updateDB<T>(fn: (db: DB) => T | Promise<T>): Promise<T> {
  const run = queue.then(async () => {
    const db = await readDB();
    const out = await fn(db);
    db.updatedAt = new Date().toISOString();
    await fs.mkdir(path.dirname(FILE), { recursive: true });
    const tmp = FILE + ".tmp";
    await fs.writeFile(tmp, JSON.stringify(db, null, 2));
    await fs.rename(tmp, FILE);
    return out;
  });
  queue = run.catch(() => undefined);
  return run;
}

export function normalizeTag(raw: string): string {
  return raw.trim().toUpperCase().replace(/^#/, "").replace(/O/g, "0");
}
