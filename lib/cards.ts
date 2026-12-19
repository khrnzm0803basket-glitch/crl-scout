import cardsJson from "@/data/cards.json";
import type { Card } from "./types";

export const CARDS: Card[] = (cardsJson as Card[]).slice().sort((a, b) => a.name.localeCompare(b.name));

const byId = new Map(CARDS.map((c) => [c.id, c]));
const byKey = new Map(CARDS.map((c) => [c.key, c]));
const byName = new Map(CARDS.map((c) => [c.name.toLowerCase(), c]));

export function cardById(id: number): Card | undefined {
  return byId.get(id);
}
export function cardByKey(key: string): Card | undefined {
  return byKey.get(key);
}
/** APIのカード（id優先、なければ名前）からkeyを得る。未知のカードは名前から作る */
export function keyFromApiCard(c: { id: number; name: string }): string {
  return byId.get(c.id)?.key ?? byName.get(c.name.toLowerCase())?.key ?? c.name.toLowerCase().replace(/[^a-z0-9]+/g, "-");
}
export function cardName(key: string): string {
  return byKey.get(key)?.name ?? key;
}
export function cardIcon(key: string): string {
  return `https://cdn.royaleapi.com/static/img/cards-150/${key}.png`;
}
export function avgElixir(keys: string[]): number | null {
  const xs = keys.map((k) => byKey.get(k)?.elixir).filter((x): x is number => typeof x === "number");
  if (xs.length === 0) return null;
  return Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10;
}
