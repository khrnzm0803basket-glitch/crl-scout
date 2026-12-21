"use client";
import { useState } from "react";
import { baseKey, cardIconCandidates, cardName, sortByRarity, variantOf } from "@/lib/cards";

const VARIANT_LABEL = { normal: "", evo: "進化", hero: "ヒーロー" } as const;

export function CardImg({ k, size = 48, dim = false, onClick, badge }: { k: string; size?: number; dim?: boolean; onClick?: () => void; badge?: string }) {
  const v = variantOf(k);
  const srcs = cardIconCandidates(k);
  // 読み込めない画像は次の候補に切り替える（k が変わったら最初から）
  const [fail, setFail] = useState({ k, n: 0 });
  const n = fail.k === k ? fail.n : 0;
  const src = srcs[Math.min(n, srcs.length - 1)];
  // 進化・ヒーローなのに通常の画像で代用しているときだけ、枠とラベルで見分けられるようにする
  const plain = v !== "normal" && cardIconCandidates(baseKey(k)).includes(src);
  return (
    <button type="button" className={`card ${dim ? "dim" : ""} v-${v} ${plain ? "plain-variant" : ""}`} style={{ width: size }} onClick={onClick} title={v === "normal" ? cardName(k) : `${cardName(k)}（${VARIANT_LABEL[v]}）`} disabled={!onClick}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt={cardName(k)} onError={() => n < srcs.length - 1 && setFail({ k, n: n + 1 })} width={size} height={size * 1.2} loading="lazy" />
      <span className="card-name">{cardName(k)}</span>
      {/* 専用の画像がないときだけ、見分けられるように小さく表示 */}
      {plain && <span className="card-variant">{VARIANT_LABEL[v]}</span>}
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
