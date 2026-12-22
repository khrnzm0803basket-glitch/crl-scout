"use client";
// 次の試合のおすすめ：残りカードと相手の傾向から、おすすめデッキ・主軸カード・呪文を出す
import { useState } from "react";
import { CardImg, Deck } from "./CardImg";
import { pct } from "./client";
import type { PoolDeck, Usage } from "@/lib/draft";
import { cardName } from "@/lib/cards";
import { coreCards, readOpponent, recommendDecks, type CoreCard, type PastGame } from "@/lib/draftAdvice";

type SideData = { tag: string; usage: Usage; used: Set<string>; past: PastGame[]; others: PoolDeck[] };

export function DraftAdvice({
  our,
  opp,
  pool,
  gamesAfter,
  nextNo,
  current,
  decided,
  name,
}: {
  our: SideData;
  opp: SideData;
  pool: PoolDeck[];
  gamesAfter: number;
  nextNo: number;
  current: boolean;
  decided: boolean;
  name: (tag: string) => string;
}) {
  const [side, setSide] = useState<"our" | "opp">("our");
  const me = side === "our" ? our : opp;
  const them = side === "our" ? opp : our;

  if (gamesAfter <= 0) {
    return (
      <div className="panel">
        <h2 style={{ margin: 0 }}>次の試合のおすすめ</h2>
        <p className="muted" style={{ marginBottom: 0 }}>
          最後の試合まで入力済みなので、この後に組むデッキはありません。
        </p>
      </div>
    );
  }

  const read = readOpponent(them.usage, them.used);
  const core = coreCards(me.usage, me.used, pool, them.used);
  const recs = recommendDecks({
    usage: me.usage,
    used: me.used,
    opp: read,
    oppUsage: them.usage,
    oppUsed: them.used,
    pool,
    others: me.others,
    gamesAfter,
    past: me.past,
    name,
  });

  return (
    <div className="panel advice">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <h2 style={{ margin: 0 }}>
          第{nextNo}試合のおすすめ：{name(me.tag)}
        </h2>
        <div className="chips">
          <button className={`chip ${side === "our" ? "on" : ""}`} onClick={() => setSide("our")}>
            自分側
          </button>
          <button className={`chip ${side === "opp" ? "on" : ""}`} onClick={() => setSide("opp")}>
            相手側
          </button>
        </div>
      </div>
      <p className="muted" style={{ margin: "4px 0 0" }}>
        {decided ? `デュエルの勝敗は決まっていますが、第${nextNo}試合もあるものとして出しています。` : ""}
        {current ? "勝敗待ちの試合のデッキも使用済みとして計算しています。" : ""}
        この後に組むデッキは最大{gamesAfter}つ。記録・API・プロ選手のデッキから、まだ使えるカードで組めるもの（2枚までなら入れ替え）を並べています。足りないときは、ほかの選手のデッキも出します。
      </p>

      <div className="draft-cols" style={{ marginTop: 10 }}>
        <div>
          <h3>おすすめデッキ</h3>
          {recs.map((r, i) => (
            <div key={r.id} className="advice-deck">
              <div className="row" style={{ alignItems: "flex-start" }}>
                <b className="advice-rank">{i + 1}</b>
                <Deck cards={r.deck} size={40} />
              </div>
              <ul className="advice-notes">
                {r.reasons.map((t) => (
                  <li key={t} className="good">{t}</li>
                ))}
                {r.warnings.map((t) => (
                  <li key={t} className="warn">{t}</li>
                ))}
              </ul>
            </div>
          ))}
          {recs.length === 0 && (
            <p className="muted">
              候補のデッキがありません。記録やAPI、プロ選手のデッキが増えると出ます。下の主軸カードと呪文を参考にしてください。
            </p>
          )}
        </div>

        <div>
          <h3>主軸になるカード（まだ使える）</h3>
          <CoreList cards={core.winCons} empty="まだ使える主軸カードの記録がありません" />
          <h3>呪文（まだ使える）</h3>
          <CoreList cards={core.spells} empty="まだ使える呪文の記録がありません" />

          <h3>相手（{name(them.tag)}）の読み</h3>
          {read.decks.length > 0 ? (
            read.decks.map(({ deck, share }) => (
              <div key={deck.id} className="draft-deck">
                <Deck cards={deck.deck} size={30} />
                <span className="muted">使う割合 {pct(share)}（{deck.count}回）</span>
              </div>
            ))
          ) : (
            <p className="muted" style={{ margin: 0 }}>過去のデッキがそのまま組める形では残っていません</p>
          )}
          <KeyRow label="まだ使える主軸" keys={read.winCons.map((w) => w.key)} rates={read.winCons.map((w) => pct(w.rate))} />
          <KeyRow label="まだ使える呪文" keys={read.spells.map((w) => w.key)} rates={read.spells.map((w) => pct(w.rate))} />
          {(read.goneWinCons.length > 0 || read.goneSpells.length > 0) && (
            <p style={{ margin: "6px 0 0" }}>
              <span className="muted">相手がもう使えない：</span>
              {[...read.goneWinCons, ...read.goneSpells].map(cardName).join("、")}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

function CoreList({ cards, empty }: { cards: CoreCard[]; empty: string }) {
  if (cards.length === 0) return <p className="muted" style={{ margin: 0 }}>{empty}</p>;
  return (
    <div className="deck">
      {cards.map((c) => (
        <div key={c.key} className="advice-core" title={c.winRate !== null ? `勝率 ${pct(c.winRate)}` : "プロ選手の使用"}>
          <CardImg k={c.key} size={44} badge={c.rate !== null ? pct(c.rate) : undefined} />
          <span className="muted">{c.count > 0 ? `勝率${pct(c.winRate)}` : `プロ${c.pros}回`}</span>
          {c.open && <span className="good-tag">通りやすい</span>}
        </div>
      ))}
    </div>
  );
}

function KeyRow({ label, keys, rates }: { label: string; keys: string[]; rates: string[] }) {
  if (keys.length === 0) return null;
  return (
    <div style={{ marginTop: 6 }}>
      <span className="muted">{label}（採用率）</span>
      <div className="deck">
        {keys.map((k, i) => (
          <CardImg key={k} k={k} size={34} badge={rates[i]} />
        ))}
      </div>
    </div>
  );
}
