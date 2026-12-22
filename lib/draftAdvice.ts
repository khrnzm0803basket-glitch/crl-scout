// ドラフト補助の「次の試合のおすすめ」。マッチ内の残りカードと、記録・API・プロ選手のデッキ、相手の傾向から出す。
// デッキは通常・進化・ヒーローを同じカードとして扱う（大会ルール: 一度使ったカードは同じマッチで再使用不可）。
import { allCards, baseKey, cardByKey, cardName } from "./cards";
import { SPELL_WEAK, countersFor, weakTo } from "./cardKnowledge";
import { conflicts, findCombos, type DeckGroup, type DraftMatch, type PoolDeck, type Usage } from "./draft";

export type CardKind = "troop" | "spell" | "building";

/** カードの種類。カードIDの先頭（26=ユニット / 27=建物 / 28=呪文）で判定する */
export function cardKind(key: string): CardKind {
  const c = cardByKey(key);
  const t = (c?.type ?? "").toLowerCase();
  if (t === "spell") return "spell";
  if (t === "building") return "building";
  if (t === "troop") return "troop";
  const prefix = Math.floor((c?.id ?? 0) / 1_000_000);
  if (prefix === 28) return "spell";
  if (prefix === 27) return "building";
  return "troop";
}

// 主軸（ウィンコン）= 建物・タワーに直接向かっていくカード（Nozo の定義 2026-12-21）
// ジャイアント系・ゴーレム系・ラヴァ・迫撃砲・クロスボウ・ゴブリンバレル・スケルトンバレル・ウォールブレイカー・ロイヤルホグ
// ＋定義に合う建物狙いのユニット（ホグライダー・エアバルーン・バトルラム・ラムライダー・ゴブリンドリル）、ディガー・スケルトンラッシュ（Nozo確認済み）
// 新カードは公式APIの名前から作ったkeyで入る
const WIN_CONDITIONS = new Set([
  "giant", "royal-giant", "goblin-giant", "electro-giant", "rune-giant",
  "golem", "elixir-golem", "minion-giant",
  "lava-hound", "mortar", "x-bow", "goblin-barrel", "skeleton-barrel", "wall-breakers", "royal-hogs",
  "hog-rider", "balloon", "battle-ram", "ram-rider", "goblin-drill", "miner", "graveyard",
]);
export function isWinCondition(key: string): boolean {
  return WIN_CONDITIONS.has(baseKey(key));
}

/**
 * 入力済みの試合の後に組むデッキ数。勝敗待ちの試合があっても、2-0 などで先に決着していても、
 * 最後の試合（BO3なら第3試合）まであるものとして数える（Nozo 2026-12-22）。
 */
export function gamesAfterCurrent(m: DraftMatch): { current: boolean; after: number; nextNo: number } {
  const last = m.games[m.games.length - 1];
  const current = Boolean(last && last.result === null && ((last.ourDeck?.length ?? 0) > 0 || (last.oppDeck?.length ?? 0) > 0));
  return { current, after: Math.max(0, m.format - m.games.length), nextNo: m.games.length + 1 };
}

// ---- 相手の読み ----

export type OppRead = {
  decks: { deck: DeckGroup; share: number }[]; // まだ組める相手のデッキ（使う割合）
  winCons: { key: string; rate: number }[]; // まだ使える主軸
  spells: { key: string; rate: number }[]; // まだ使える呪文
  goneWinCons: string[]; // もう使えない主軸
  goneSpells: string[]; // もう使えない呪文
};

export function readOpponent(usage: Usage, used: Set<string>): OppRead {
  const ready = usage.decks.filter((d) => conflicts(d.deck, used).length === 0);
  const sum = ready.reduce((a, d) => a + d.count, 0) || 1;
  const remaining = usage.cards.filter((c) => !used.has(c.key));
  return {
    decks: ready.slice(0, 4).map((deck) => ({ deck, share: deck.count / sum })),
    winCons: remaining.filter((c) => isWinCondition(c.key)).slice(0, 6).map(({ key, rate }) => ({ key, rate })),
    spells: remaining.filter((c) => cardKind(c.key) === "spell" && !isWinCondition(c.key)).slice(0, 6).map(({ key, rate }) => ({ key, rate })),
    goneWinCons: [...used].filter(isWinCondition),
    goneSpells: [...used].filter((k) => cardKind(k) === "spell" && !isWinCondition(k)),
  };
}

// ---- 主軸カード・呪文 ----

export type CoreCard = { key: string; count: number; decided: number; rate: number | null; winRate: number | null; pros: number; open?: boolean };

const weight = (c: CoreCard) => (c.count ? c.count * ((c.decided * (c.winRate ?? 0) + 1) / (c.decided + 2)) : 0);

/** まだ使える主軸カードと呪文を、自分の採用回数（なければプロ選手の使用数）の多い順に */
export function coreCards(
  usage: Usage,
  used: Set<string>,
  pool: PoolDeck[],
  oppUsed: Set<string> = new Set(),
): { winCons: CoreCard[]; spells: CoreCard[] } {
  const proCount = new Map<string, number>();
  for (const d of pool) for (const k of new Set(d.deck.map(baseKey))) proCount.set(k, (proCount.get(k) ?? 0) + d.count);
  const mine = new Map(usage.cards.map((c) => [c.key, c]));
  const keys = new Set([...mine.keys(), ...proCount.keys()]);
  const list: CoreCard[] = [...keys]
    .filter((k) => !used.has(k))
    .map((k) => {
      const c = mine.get(k);
      return { key: k, count: c?.count ?? 0, decided: c?.decided ?? 0, rate: c ? c.rate : null, winRate: c ? c.winRate : null, pros: proCount.get(k) ?? 0 };
    })
    // 使った回数が多く、勝てているものを上に（勝率は少ない回数でぶれないよう補正）
    .sort((a, b) => weight(b) - weight(a) || b.pros - a.pros);
  // 相手が特に強いメタカードを使い切った主軸は「通りやすい」として先頭に
  const winCons = list.filter((c) => isWinCondition(c.key));
  for (const c of winCons) {
    const m = countersFor([c.key])[0];
    // 特に強いメタを使い切った、または（特に強いメタの指定がなければ）メタの半分以上を使い切った
    const gone = m ? m.counters.filter((k) => oppUsed.has(k)).length : 0;
    c.open = Boolean(m && (m.key.some((k) => oppUsed.has(k)) || (m.key.length === 0 && gone * 2 >= m.counters.length)));
  }
  winCons.sort((a, b) => Number(b.open) - Number(a.open));
  return {
    winCons: winCons.slice(0, 8),
    spells: list.filter((c) => cardKind(c.key) === "spell" && !isWinCondition(c.key)).slice(0, 8),
  };
}

// ---- おすすめデッキ ----

export type PastGame = { ourDeck: string[]; oppDeck: string[]; win: boolean | null; hardCards: string[] };

/** 記録から、その選手から見た過去の試合（自分のデッキ・相手のデッキ・勝敗・きつかったカード） */
export function pastGames(matches: DraftMatch[], tag: string): PastGame[] {
  const out: PastGame[] = [];
  for (const m of matches) {
    const asOur = m.ourTag === tag;
    if (!asOur && m.oppTag !== tag) continue;
    for (const g of m.games) {
      if (!g.ourDeck?.length || !g.oppDeck?.length) continue;
      const res = g.result === null ? null : asOur ? g.result === "win" : g.result === "loss";
      out.push({
        ourDeck: (asOur ? g.ourDeck : g.oppDeck).map(baseKey),
        oppDeck: (asOur ? g.oppDeck : g.ourDeck).map(baseKey),
        win: res,
        hardCards: asOur ? (g.hardCards ?? []).map(baseKey) : [],
      });
    }
  }
  return out;
}

export type Swap = { out: string; in: string };
export type DeckRec = {
  id: string;
  deck: string[];
  swaps: Swap[];
  score: number;
  selfCount: number;
  selfWins: number;
  proPlayers: string[];
  reasons: string[]; // 良い点
  warnings: string[]; // 気をつける点
};

type Input = {
  usage: Usage; // おすすめを出す側の採用率（記録＋API）
  used: Set<string>; // その側がこのマッチで使用済み
  opp: OppRead;
  oppUsage: Usage;
  oppUsed: Set<string>;
  pool: PoolDeck[]; // プロ選手のバトル履歴
  others?: PoolDeck[]; // 記録にあるほかの選手のデッキ。候補が足りないときだけ使う
  gamesAfter: number; // 次の試合を含め、この後に組むデッキ数
  past: PastGame[];
  name: (tag: string) => string;
};

const pctText = (x: number) => `${Math.round(x * 100)}%`;

/** 使用済みカードの代わりに入れるカード。同じ種類・エリクサー差1以内で、自分がよく使う（なければプロがよく使う）もの */
function replacement(out: string, taken: Set<string>, cardRate: Map<string, number>, proCount: Map<string, number>): string | null {
  const kind = cardKind(out);
  const el = cardByKey(out)?.elixir ?? 0;
  let best: { k: string; s: number } | null = null;
  for (const c of allCards()) {
    if (taken.has(c.key) || isWinCondition(c.key) || cardKind(c.key) !== kind) continue;
    if (el && c.elixir && Math.abs(c.elixir - el) > 1) continue;
    const s = (cardRate.get(c.key) ?? 0) * 10 + Math.log1p(proCount.get(c.key) ?? 0) - Math.abs((c.elixir || el) - el) * 0.2;
    if (s <= 0) continue;
    if (!best || s > best.s) best = { k: c.key, s };
  }
  return best?.k ?? null;
}

/**
 * おすすめデッキ。自分の使ったデッキとプロ選手のデッキから出し、足りない分はほかの選手のデッキで補う
 * （2試合目までに手持ちのカードを使い切っていても、何も出ないことがないようにする）。
 */
export function recommendDecks(inp: Input, limit = 5): DeckRec[] {
  const main = rankDecks(inp, limit);
  if (main.length >= limit || !inp.others?.length) return main;
  const seen = new Set(main.map((r) => r.id));
  const extra = rankDecks({ ...inp, pool: inp.others }, limit * 2).filter((r) => !seen.has(r.id));
  return [...main, ...extra].slice(0, limit);
}

function rankDecks(inp: Input, limit: number): DeckRec[] {
  const { usage, used, opp, pool, gamesAfter, past } = inp;
  if (gamesAfter <= 0) return [];
  const cardRate = new Map(usage.cards.map((c) => [c.key, c.rate]));
  const proCount = new Map<string, number>();
  for (const d of pool) for (const k of new Set(d.deck.map(baseKey))) proCount.set(k, (proCount.get(k) ?? 0) + d.count);
  const selfById = new Map(usage.decks.map((d) => [d.id, d]));
  const proById = new Map(pool.map((d) => [d.id, d]));

  // 候補：自分の使ったデッキとプロ選手のデッキ。使用済みが2枚までなら入れ替えて使う（主軸が使用済みなら外す）
  const cands = new Map<string, { deck: string[]; swaps: Swap[]; base: DeckGroup }>();
  for (const base of [...usage.decks.slice(0, 40), ...pool.slice(0, 60)]) {
    const bad = conflicts(base.deck, used);
    if (bad.length > 2 || bad.some(isWinCondition)) continue;
    const taken = new Set([...used, ...base.deck.map(baseKey)]);
    const swaps: Swap[] = [];
    let deck = [...base.deck];
    let ok = true;
    for (const out of bad) {
      const rep = replacement(out, taken, cardRate, proCount);
      if (!rep) {
        ok = false;
        break;
      }
      taken.add(rep);
      swaps.push({ out, in: rep });
      deck = deck.map((k) => (baseKey(k) === out ? rep : k));
    }
    if (!ok) continue;
    const id = deck.map(baseKey).sort().join(",");
    const prev = cands.get(id);
    if (!prev || swaps.length < prev.swaps.length) cands.set(id, { deck, swaps, base });
  }

  // 相手の主軸の重み（使う割合）
  const oppWin = new Map(opp.winCons.map((w) => [w.key, w.rate]));
  const oppLeft = (k: string) => !inp.oppUsed.has(k);
  const oppKnown = new Set(inp.oppUsage.cards.map((c) => c.key)); // 相手が使ったことのあるカード
  const oppCardRate = new Map(inp.oppUsage.cards.map((c) => [c.key, c.rate]));

  const recs: DeckRec[] = [];
  for (const [id, c] of cands) {
    const keys = c.deck.map(baseKey);
    const self = selfById.get(id);
    const pro = proById.get(id) ?? proById.get(c.base.id);
    const selfCount = self?.count ?? 0;
    const selfWins = self?.wins ?? 0;
    const selfDecided = self?.decided ?? 0;
    const familiarity = keys.reduce((a, k) => a + (cardRate.get(k) ?? 0), 0) / keys.length;
    const reasons: string[] = [];
    const warnings: string[] = [];
    let score = 2 * familiarity + Math.log1p(selfCount) + 0.5 * Math.log1p(pro?.players.length ?? 0) - 0.4 * c.swaps.length;

    if (selfCount > 0) {
      const wr = (selfWins + 1) / (selfDecided + 2);
      score += (wr - 0.5) * 2;
      reasons.push(`このデッキを${selfCount}回使用${selfDecided > 0 ? `・${selfWins}勝${selfDecided - selfWins}敗` : ""}`);
    } else if (familiarity >= 0.25) reasons.push(`使い慣れたカードが多い（平均採用率 ${pctText(familiarity)}）`);
    if (pro && pro.players.length > 0) reasons.push(`${inp.pool === inp.others ? "ほかの選手" : "プロ選手"} ${pro.players.map(inp.name).join("・")} が使用`);

    // 相手の傾向との相性：同じ主軸で戦った記録のうち、相手がまだ使える主軸との対戦成績
    const myWin = keys.filter(isWinCondition);
    for (const [w, rate] of oppWin) {
      const games = past.filter((g) => g.win !== null && g.oppDeck.includes(w) && myWin.some((x) => g.ourDeck.includes(x)));
      if (games.length === 0) continue;
      const wins = games.filter((g) => g.win).length;
      const adj = ((wins + 1) / (games.length + 2) - 0.5) * 2 * rate;
      score += adj;
      const text = `${cardName(w)}相手に同じ主軸で${wins}勝${games.length - wins}敗`;
      if (wins * 2 >= games.length) reasons.push(text);
      else warnings.push(text);
    }
    // きつかったカード：同じ主軸のときに相手に出されてきつかったカードを、相手がまだ使える
    const hard = new Map<string, number>();
    for (const g of past) if (myWin.some((x) => g.ourDeck.includes(x))) for (const h of g.hardCards) if (oppLeft(h)) hard.set(h, (hard.get(h) ?? 0) + 1);
    const hardList = [...hard.entries()]
      .filter(([k]) => oppKnown.size === 0 || oppKnown.has(k))
      .sort((a, b) => b[1] - a[1]);
    if (hardList.length > 0) {
      score -= 0.3 * Math.min(hardList.length, 3);
      warnings.push(`苦戦したカードを相手がまだ使える：${hardList.slice(0, 3).map(([k]) => cardName(k)).join("、")}`);
    }
    // 呪文に弱いユニット：相手がまだ使える呪文（使ったことがあるもの。記録がなければ全部）に弱いカードが入っていれば注意
    for (const spell of Object.keys(SPELL_WEAK)) {
      // 逆向き：相手がこのマッチでその呪文を使い切っていれば、弱いユニットが活きるので加点
      if (!oppLeft(spell)) {
        const weak = weakTo(spell, c.deck);
        if (weak.length > 0) {
          score += 0.3 * weak.length;
          reasons.push(`相手はもう${cardName(spell)}を使えない：${weak.map(cardName).join("、")}が活きる`);
        }
        continue;
      }
      if (oppKnown.size > 0 && !oppKnown.has(spell)) continue;
      const weak = weakTo(spell, c.deck);
      if (weak.length === 0) continue;
      const rate = oppCardRate.get(spell) ?? 0.3;
      score -= 0.6 * rate * weak.length;
      warnings.push(`相手がまだ${cardName(spell)}を使える（採用率${pctText(rate)}）：${weak.map(cardName).join("、")}が弱い`);
    }

    // 主軸へのメタカード：相手がまだ使える（使ったことがあるもの。記録がなければ全部）なら注意
    for (const { winCon, counters, key } of countersFor(c.deck)) {
      // 相手がこのマッチでメタカードを使い切っていれば、その主軸は通りやすいので加点（特に強いメタなら大きく）
      const gone = counters.filter((k) => !oppLeft(k));
      if (gone.length > 0) {
        const goneKey = gone.filter((k) => key.includes(k));
        score += 0.3 * gone.length + 0.9 * goneKey.length;
        reasons.push(`相手はもう${gone.map(cardName).join("・")}を使えない：${cardName(winCon)}が通りやすい`);
      }
      const live = counters.filter((k) => oppLeft(k) && (oppKnown.size === 0 || oppKnown.has(k)));
      if (live.length === 0) continue;
      const rate = Math.max(...live.map((k) => oppCardRate.get(k) ?? 0.3));
      score -= 0.8 * rate;
      warnings.push(`相手がまだ${live.map(cardName).join("・")}を使える：${cardName(winCon)}に強い`);
    }

    c.swaps.forEach((s) => warnings.push(`使用済みの${cardName(s.out)}を${cardName(s.in)}に入れ替え`));
    recs.push({ id, deck: c.deck, swaps: c.swaps, score, selfCount, selfWins, proPlayers: pro?.players ?? [], reasons, warnings });
  }

  recs.sort((a, b) => b.score - a.score);

  // この後も試合がある（BO5など）なら、このデッキを使った後に残りの試合分のデッキが組めるか確かめる
  if (gamesAfter > 1) {
    const groups: DeckGroup[] = [...usage.decks, ...pool];
    for (const r of recs.slice(0, 15)) {
      const after = new Set([...used, ...r.deck.map(baseKey)]);
      const ok = findCombos(groups, after, gamesAfter - 1, 1).length > 0;
      if (ok) r.reasons.push(`使った後も残り${gamesAfter - 1}試合分のデッキが組める`);
      else {
        r.score -= 0.8;
        r.warnings.push(`使うと残り${gamesAfter - 1}試合分のデッキが手持ちの候補だけでは組めない`);
      }
    }
    recs.sort((a, b) => b.score - a.score);
  }
  return recs.slice(0, limit);
}
