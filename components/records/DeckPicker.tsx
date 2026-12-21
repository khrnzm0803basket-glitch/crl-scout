"use client";
import { useMemo, useState } from "react";
import { CardImg } from "@/components/CardImg";
import { allCards, baseKey, cardMatches, cardByKey, compareRarity, sortByRarity, variantOf, withVariant, sortDeck } from "@/lib/cards";
import type { Variant } from "@/lib/types";

/** デッキ8枚の入力。rank の順にカードを並べ、used のカードは暗くする（同じマッチで使用済み） */
export function DeckPicker({ value, onChange, rank = [], used = new Set<string>() }: { value: string[]; onChange: (d: string[]) => void; rank?: string[]; used?: Set<string> }) {
  const [q, setQ] = useState("");
  const ordered = useMemo(() => {
    const r = new Map(rank.map((k, i) => [k, i]));
    const s = q;
    return allCards()
      .filter((c) => cardMatches(c, s))
      .sort((a, b) => (r.get(a.key) ?? 999) - (r.get(b.key) ?? 999) || compareRarity(a.key, b.key));
  }, [rank, q]);
  const inDeck = new Set(value.map(baseKey));
  const toggle = (k: string) => {
    const b = baseKey(k);
    onChange(inDeck.has(b) ? value.filter((x) => baseKey(x) !== b) : value.length < 8 ? sortDeck([...value, b]) : value);
    setQ("");
  };
  const setVariant = (i: number, v: Variant) => onChange(sortDeck(value.map((x, j) => (j === i ? withVariant(x, variantOf(x) === v ? "normal" : v) : x))));

  return (
    <div className="picker">
      <div className="slots">
        {Array.from({ length: 8 }, (_, i) => (value[i] ? <CardImg key={value[i]} k={value[i]} onClick={() => toggle(value[i])} /> : <div key={i} className="card empty" />))}
      </div>
      {value.length > 0 && (
        <div className="variants">
          {Array.from({ length: 8 }, (_, i) => {
            const k = value[i];
            if (!k) return <span key={i} />;
            const c = cardByKey(k);
            const v = variantOf(k);
            const known = Boolean(c?.icon);
            return (
              <span key={i} style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                {<button type="button" className={`${v === "evo" ? "evo" : ""} ${known && !c?.evoIcon ? "nodata" : ""}`} onClick={() => setVariant(i, "evo")}>進化</button>}
                {<button type="button" className={`${v === "hero" ? "hero" : ""} ${known && !c?.heroIcon ? "nodata" : ""}`} onClick={() => setVariant(i, "hero")}>ヒーロー</button>}
              </span>
            );
          })}
        </div>
      )}
      <input type="search" placeholder="カード名で検索（ひらがな・カタカナ・英語）" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="grid">
        {ordered.map((c) => (
          <CardImg key={c.key} k={c.key} onClick={() => toggle(c.key)} dim={inDeck.has(c.key) || used.has(c.key)} />
        ))}
      </div>
    </div>
  );
}

/** 決まったカードの中から何枚か選ぶ（きつかったカード・刺さったカード） */
export function CardChooser({ from, value, onChange }: { from: string[]; value: string[]; onChange: (v: string[]) => void }) {
  if (!from.length) return <p className="muted" style={{ margin: 0 }}>先にデッキを入れると選べます</p>;
  const on = new Set(value.map(baseKey));
  return (
    <div className="deck">
      {sortByRarity(from).map((k) => (
        <CardImg key={k} k={k} size={42} dim={!on.has(baseKey(k))} onClick={() => onChange(on.has(baseKey(k)) ? value.filter((x) => baseKey(x) !== baseKey(k)) : [...value, baseKey(k)])} />
      ))}
    </div>
  );
}
