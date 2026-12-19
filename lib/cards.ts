import cardsJson from "@/data/cards.json";
import type { ApiCard, Card, Variant } from "./types";

// 同梱の一覧（APIキーがないとき用）。公式APIから取れたら registerCards で上書き・追加する
let cards: Card[] = [];
const byId = new Map<number, Card>();
const byKey = new Map<string, Card>();
const byName = new Map<string, Card>();

function slug(name: string) {
  return name.toLowerCase().replace(/\./g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

export function registerCards(list: Card[]) {
  for (const c of list) {
    const prev = byId.get(c.id);
    const merged: Card = prev ? { ...prev, ...c, key: prev.key } : c;
    byId.set(merged.id, merged);
    byKey.set(merged.key, merged);
    byName.set(merged.name.toLowerCase(), merged);
  }
  cards = [...byId.values()].sort((a, b) => a.name.localeCompare(b.name));
}
registerCards(cardsJson as Card[]);

export function allCards(): Card[] {
  return cards;
}

/** 公式APIの /cards の1枚を Card に変換 */
export function cardFromApi(c: ApiCard): Card {
  const known = byId.get(c.id);
  return {
    key: known?.key ?? slug(c.name),
    name: c.name,
    elixir: c.elixirCost ?? known?.elixir ?? 0,
    rarity: c.rarity ?? known?.rarity ?? "",
    id: c.id,
    icon: c.iconUrls?.medium,
    evoIcon: c.iconUrls?.evolutionMedium,
    heroIcon: c.iconUrls?.heroMedium,
  };
}

export function baseKey(k: string): string {
  return k.split(":")[0];
}
export function variantOf(k: string): Variant {
  const v = k.split(":")[1];
  return v === "evo" || v === "hero" ? v : "normal";
}
export function withVariant(k: string, v: Variant): string {
  return v === "normal" ? baseKey(k) : `${baseKey(k)}:${v}`;
}

/** バトルログのカードから "key" / "key:evo" / "key:hero" を得る */
export function keyFromApiCard(c: ApiCard): string {
  const known = byId.get(c.id) ?? byName.get(c.name.toLowerCase());
  const key = known?.key ?? slug(c.name);
  const lvl = c.evolutionLevel ?? 0;
  if (lvl <= 0) return key;
  const canEvo = Boolean(known?.evoIcon ?? c.iconUrls?.evolutionMedium);
  const canHero = Boolean(known?.heroIcon ?? c.iconUrls?.heroMedium);
  // 推測：進化とヒーローの両方があるカードは evolutionLevel 1=進化、2=ヒーロー
  if (canHero && (!canEvo || lvl >= 2)) return `${key}:hero`;
  return `${key}:evo`;
}

export function cardByKey(key: string): Card | undefined {
  return byKey.get(baseKey(key));
}
export function cardName(key: string): string {
  const c = byKey.get(baseKey(key));
  return c?.name ?? baseKey(key);
}
export function cardIcon(key: string): string {
  const c = byKey.get(baseKey(key));
  const v = variantOf(key);
  if (v === "hero" && c?.heroIcon) return c.heroIcon;
  if (v === "evo" && c?.evoIcon) return c.evoIcon;
  return c?.icon ?? `https://cdn.royaleapi.com/static/img/cards-150/${baseKey(key)}${v === "evo" ? "-ev1" : v === "hero" ? "-hero" : ""}.png`;
}
export function avgElixir(keys: string[]): number | null {
  const xs = keys.map((k) => byKey.get(baseKey(k))?.elixir).filter((x): x is number => typeof x === "number" && x > 0);
  if (xs.length === 0) return null;
  return Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10;
}

const RARITY_ORDER = ["common", "rare", "epic", "legendary", "champion"];
function rarityRank(key: string): number {
  const r = RARITY_ORDER.indexOf((byKey.get(baseKey(key))?.rarity ?? "").toLowerCase());
  return r < 0 ? RARITY_ORDER.length : r;
}
/** レア度順（ノーマル→レア→エピック→ウルトラレア→チャンピオン）、同じレア度はエリクサーの安い順 */
export function compareRarity(a: string, b: string): number {
  const el = (k: string) => byKey.get(baseKey(k))?.elixir ?? 99;
  return rarityRank(a) - rarityRank(b) || el(a) - el(b) || cardName(a).localeCompare(cardName(b));
}
export function sortByRarity(keys: string[]): string[] {
  return [...keys].sort(compareRarity);
}
