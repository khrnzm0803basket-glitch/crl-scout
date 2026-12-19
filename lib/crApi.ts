// Clash Royale 公式APIの呼び出し。CR_API_TOKEN が無いときはサンプルデータを返す。
import type { ApiBattle, ApiCard, Card } from "./types";
import { allCards, cardFromApi, registerCards } from "./cards";

const BASE = process.env.CR_API_BASE || "https://proxy.royaleapi.dev/v1";
const TOKEN = process.env.CR_API_TOKEN;

export const isMock = !TOKEN;

const cache = new Map<string, { at: number; data: unknown }>();
const TTL_MS = 60_000;

async function get<T>(pathname: string, fresh = false): Promise<T> {
  const hit = cache.get(pathname);
  if (!fresh && hit && Date.now() - hit.at < TTL_MS) return hit.data as T;
  const res = await fetch(BASE + pathname, {
    headers: { Authorization: `Bearer ${TOKEN}` },
    cache: "no-store",
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`公式APIエラー ${res.status}: ${body.slice(0, 200)}`);
  }
  const data = (await res.json()) as T;
  cache.set(pathname, { at: Date.now(), data });
  return data;
}

export async function getPlayer(tag: string): Promise<{ tag: string; name: string; clan?: { name: string } }> {
  if (isMock) return { tag: "#" + tag, name: `サンプル選手 ${tag.slice(0, 3)}`, clan: { name: "サンプルチーム" } };
  return get(`/players/%23${encodeURIComponent(tag)}`);
}

export async function getBattlelog(tag: string, fresh = false): Promise<ApiBattle[]> {
  if (isMock) return mockBattlelog(tag);
  return get(`/players/%23${encodeURIComponent(tag)}/battlelog`, fresh);
}

let cardsLoadedAt = 0;
/** 公式APIのカード一覧を取り込む（1時間に1回）。新カードや進化・ヒーローの画像もここから入る */
export async function loadCards(): Promise<Card[]> {
  if (!isMock && Date.now() - cardsLoadedAt > 3600_000) {
    try {
      const j = await get<{ items: ApiCard[] }>("/cards", true);
      registerCards(j.items.map(cardFromApi));
      cardsLoadedAt = Date.now();
    } catch (e) {
      console.error("カード一覧の取得に失敗", e);
    }
  }
  return allCards();
}

/** "20261219T150000.000Z" → Date */
export function parseBattleTime(s: string): Date {
  const m = s.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})/);
  if (!m) return new Date(s);
  return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]));
}

// ---- サンプルデータ（APIキーなしでも画面を確認できるように） ----
function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}
function fmt(d: Date) {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}T${p(d.getUTCHours())}${p(d.getUTCMinutes())}${p(d.getUTCSeconds())}.000Z`;
}
function mockBattlelog(tag: string): ApiBattle[] {
  let seed = 0;
  for (const ch of tag) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
  const r = rng(seed);
  const pick = (n: number) => {
    const CARDS = allCards();
    const pool = CARDS.slice();
    const out = [];
    for (let i = 0; i < n; i++) out.push(pool.splice(Math.floor(r() * pool.length), 1)[0]);
    return out;
  };
  // 得意なカード群を作り、そこから多めに選ぶ
  const CARDS = allCards();
  const favorites = pick(14);
  const types = ["pathOfLegend", "pathOfLegend", "friendly", "riverRaceDuel", "challenge"];
  const now = Date.now();
  return Array.from({ length: 25 }, (_, i) => {
    const deckSet = new Map<number, (typeof CARDS)[number]>();
    while (deckSet.size < 8) {
      const c = r() < 0.7 ? favorites[Math.floor(r() * favorites.length)] : CARDS[Math.floor(r() * CARDS.length)];
      deckSet.set(c.id, c);
    }
    const win = r() < 0.58;
    const my = win ? 1 + Math.floor(r() * 3) : Math.floor(r() * 2);
    const op = win ? Math.floor(r() * my) : my + 1 + Math.floor(r() * (2 - my));
    return {
      type: types[Math.floor(r() * types.length)],
      battleTime: fmt(new Date(now - (i * 3 + r() * 3) * 3600_000)),
      gameMode: { id: 0, name: "Ladder" },
      team: [{ tag: "#" + tag, name: "サンプル", crowns: my, cards: [...deckSet.values()].map((c, j) => ({ id: c.id, name: c.name, level: 14, evolutionLevel: j < 2 && r() < 0.5 ? 1 : 0 })) }],
      opponent: [{ tag: "#X", name: "相手", crowns: Math.min(op, 3), cards: pick(8).map((c) => ({ id: c.id, name: c.name, level: 14 })) }],
    };
  });
}
