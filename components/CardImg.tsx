"use client";
import { cardIcon, cardName, sortByRarity, variantImageMissing, variantOf } from "@/lib/cards";

const VARIANT_LABEL = { normal: "", evo: "進化", hero: "ヒーロー" } as const;

export function CardImg({ k, size = 48, dim = false, onClick, badge }: { k: string; size?: number; dim?: boolean; onClick?: () => void; badge?: string }) {
  const v = variantOf(k);
  return (
    <button type="button" className={`card ${dim ? "dim" : ""} v-${v}`} style={{ width: size }} onClick={onClick} title={v === "normal" ? cardName(k) : `${cardName(k)}（${VARIANT_LABEL[v]}）`} disabled={!onClick}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={cardIcon(k)} alt={cardName(k)} width={size} height={size * 1.2} loading="lazy" />
      <span className="card-name">{cardName(k)}</span>
      {/* 専用の画像がないときだけ、見分けられるように小さく表示 */}
      {variantImageMissing(k) && <span className="card-variant">{VARIANT_LABEL[v]}</span>}
      {badge && <span className="card-badge">{badge}</span>}
    </button>
  );
}

export function Deck({ cards, size = 40 }: { cards: string[]; size?: number }) {
  return (
    <div className="deck">
      {sortByRarity(cards).map((k) => (
        <CardImg key={k} k={k} size={size} />
      ))}
      {Array.from({ length: Math.max(0, 8 - cards.length) }, (_, i) => (
        <div key={"e" + i} className="card empty" style={{ width: size, height: size * 1.2 }} />
      ))}
    </div>
  );
}
