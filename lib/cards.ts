import cardsJson from "@/data/cards.json";
import jaJson from "@/data/cards-ja.json";
import type { ApiCard, Card, Variant } from "./types";

// 同梱の一覧（APIキーがないとき用）。公式APIから取れたら registerCards で上書き・追加する
let cards: Card[] = [];
const byId = new Map<number, Card>();
const byKey = new Map<string, Card>();
const byName = new Map<string, Card>();

// 日本語名。公式APIは英語名しか返さないので、IDか英語名から引く
const JA_BY_ID = jaJson.byId as Record<string, string>;
const JA_BY_NAME = jaJson.byName as Record<string, string>;
// 俗称（Nozo指定）。英語名 → 俗称の一覧。先頭を表示名にし、どれでも検索できる
const NICK_BY_NAME = jaJson.nickByName as Record<string, string[]>;
function jaOf(c: Card): string | undefined {
  return c.ja ?? JA_BY_ID[String(c.id)] ?? JA_BY_NAME[c.name];
}

/** 検索用：小文字、ひらがな→カタカナ、空白・記号を除く */
export function normalizeSearch(s: string): string {
  return s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\u3041-\u3096]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) + 0x60))
    .replace(/[\s.・\-ー]/g, "");
}
/** カードが検索語に合うか（日本語名・英語名どちらでも） */
export function cardMatches(c: Card, q: string): boolean {
  const s = normalizeSearch(q);
  if (!s) return true;
  return [...(c.nick ?? []), c.ja ?? "", c.name, c.key].some((x) => normalizeSearch(x).includes(s));
}

function slug(name: string) {
  return name.toLowerCase().replace(/\./g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

export function registerCards(list: Card[]) {
  for (const c of list) {
    const prev = byId.get(c.id);
    const merged: Card = prev ? { ...prev, ...c, key: prev.key } : { ...c };
    merged.ja = jaOf(merged);
    merged.nick = merged.nick ?? NICK_BY_NAME[merged.name];
    byId.set(merged.id, merged);
    byKey.set(merged.key, merged);
    byName.set(merged.name.toLowerCase(), merged);
  }
  cards = [...byId.values()].sort((a, b) => (a.ja ?? a.name).localeCompare(b.ja ?? b.name, "ja"));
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
  return c?.nick?.[0] ?? c?.ja ?? c?.name ?? baseKey(key);
}
export function cardIcon(key: string): string {
  const c = byKey.get(baseKey(key));
  const v = variantOf(key);
  if (v === "hero" && c?.heroIcon) return c.heroIcon;
  if (v === "evo" && c?.evoIcon) return c.evoIcon;
  return c?.icon ?? `https://cdn.royaleapi.com/static/img/cards-150/${baseKey(key)}${v === "evo" ? "-ev1" : v === "hero" ? "-hero" : ""}.png`;
}
/**
 * 画像の候補を順に返す。公式APIに進化・ヒーローの画像がまだないカード（追加直後の進化など）は
 * RoyaleAPIの画像を試し、それも無ければ通常の画像にする
 */
export function cardIconCandidates(key: string): string[] {
  const c = byKey.get(baseKey(key));
  const v = variantOf(key);
  const b = baseKey(key);
  const ra = (suffix: string) => `https://cdn.royaleapi.com/static/img/cards-150/${b}${suffix}.png`;
  const out: string[] = [];
  if (v === "evo") out.push(c?.evoIcon ?? "", ra("-ev1"));
  if (v === "hero") out.push(c?.heroIcon ?? "", ra("-hero"));
  out.push(c?.icon ?? "", ra(""));
  return [...new Set(out.filter(Boolean))];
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
  return rarityRank(a) - rarityRank(b) || el(a) - el(b) || cardName(a).localeCompare(cardName(b), "ja");
}
/** エリクサー順（安い順、不明は最後）、同じエリクサーはレア度順。デッキ入力のカード一覧で使う */
export function compareElixir(a: string, b: string): number {
  const el = (k: string) => byKey.get(baseKey(k))?.elixir || 99;
  return el(a) - el(b) || compareRarity(a, b);
}
export function sortByRarity(keys: string[]): string[] {
  return [...keys].sort(compareRarity);
}

function isSpell(key: string): boolean {
  const c = byKey.get(baseKey(key));
  if (!c) return false;
  return c.type ? c.type.toLowerCase() === "spell" : Math.floor(c.id / 1_000_000) === 28;
}
function isHeroOrChampion(key: string): boolean {
  return variantOf(key) === "hero" || (byKey.get(baseKey(key))?.rarity ?? "").toLowerCase() === "champion";
}
/**
 * デッキの並び順（Nozo指定）：
 * 進化 → ヒーローかチャンピオン → 2枚目の進化 → 呪文以外をエリクサーの重い順 → 呪文をエリクサーの多い順。
 * 該当がない枠は詰める。
 */
export function sortDeck(keys: string[]): string[] {
  const el = (k: string) => byKey.get(baseKey(k))?.elixir ?? 0;
  const heavy = (a: string, b: string) => el(b) - el(a) || cardName(a).localeCompare(cardName(b), "ja");
  const rest = [...keys];
  const take = (pred: (k: string) => boolean) => {
    const cand = rest.filter(pred).sort(heavy);
    if (!cand.length) return [];
    rest.splice(rest.indexOf(cand[0]), 1);
    return [cand[0]];
  };
  const evo = (k: string) => variantOf(k) === "evo";
  const head = take(evo);
  const hero = take((k) => variantOf(k) === "hero");
  head.push(...(hero.length ? hero : take(isHeroOrChampion)));
  head.push(...take(evo));
  const troops = rest.filter((k) => !isSpell(k)).sort(heavy);
  const spells = rest.filter(isSpell).sort(heavy);
  return [...head, ...troops, ...spells];
}
