"use client";
import { useMemo, useState } from "react";
import { useSharedState, useAnalysis, post } from "@/components/client";
import { CardImg } from "@/components/CardImg";
import { allCards, baseKey, cardMatches, cardByKey, compareRarity, variantOf, withVariant, sortDeck } from "@/lib/cards";
import type { Variant } from "@/lib/types";
import type { GameResult } from "@/lib/types";

export default function MobileInput() {
  const { state, refresh } = useSharedState(3000);
  const [deck, setDeck] = useState<string[]>([]);
  const [q, setQ] = useState("");
  const [result, setResult] = useState<GameResult>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const match = state?.match;
  const { data } = useAnalysis(match?.opponentTag ?? null);

  // 他の試合で使ったカード
  const usedElsewhere = useMemo(
    () => new Set((match?.games ?? []).filter((g) => g.id !== editing).flatMap((g) => g.deck.map(baseKey))),
    [match, editing],
  );

  // 相手がよく使うカードを先頭に並べる
  const ordered = useMemo(() => {
    const rank = new Map((data?.cardUsage ?? []).map((c, i) => [c.key, i]));
    const s = q;
    return allCards().filter((c) => cardMatches(c, s)).sort(
      (a, b) => (rank.get(a.key) ?? 999) - (rank.get(b.key) ?? 999) || compareRarity(a.key, b.key),
    );
  }, [data, q]);

  if (!state || !match) return <p style={{ padding: 16 }}>読み込み中…</p>;

  // 同じカードの通常・進化・ヒーローは1枚として扱う
  const toggle = (k: string) => {
    const b = baseKey(k);
    setDeck((d) => (d.some((x) => baseKey(x) === b) ? d.filter((x) => baseKey(x) !== b) : d.length < 8 ? sortDeck([...d, b]) : d));
    setQ("");
  };
  const setVariant = (i: number, v: Variant) => setDeck((d) => sortDeck(d.map((x, j) => (j === i ? withVariant(x, variantOf(x) === v ? "normal" : v) : x))));
  const inDeck = new Set(deck.map(baseKey));
  const reset = () => {
    setDeck([]);
    setResult(null);
    setEditing(null);
  };
  const save = async () => {
    setSaving(true);
    setMsg(null);
    try {
      if (editing) await post("/api/match", { action: "updateGame", id: editing, deck, result });
      else await post("/api/match", { action: "addGame", deck, result });
      reset();
      setMsg("保存しました。PC画面に反映されます");
      refresh();
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setSaving(false);
    }
  };
  const gameNo = editing ? match.games.findIndex((g) => g.id === editing) + 1 : match.games.length + 1;

  return (
    <div className="m">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <h1>試合入力</h1>
        <a href="/">PC画面</a>
      </div>
      <select
        value={match.opponentTag ?? ""}
        onChange={(e) => post("/api/match", { action: "setOpponent", tag: e.target.value || null }).then(refresh)}
        style={{ fontSize: 16, padding: 10 }}
      >
        <option value="">対戦相手を選ぶ</option>
        {state.players.map((p) => (
          <option key={p.tag} value={p.tag}>
            {p.name ?? p.tag}
            {p.team ? `（${p.team}）` : ""}
          </option>
        ))}
      </select>

      {match.games.length > 0 && (
        <div className="stack" style={{ gap: 4 }}>
          {match.games.map((g, i) => (
            <div key={g.id} className="row" style={{ justifyContent: "space-between" }}>
              <span>
                第{i + 1}試合 <span className={g.result === "win" ? "res-win" : g.result === "loss" ? "res-loss" : "muted"}>{g.result === "win" ? "勝ち" : g.result === "loss" ? "負け" : "勝敗待ち"}</span>
                <span className="muted">（{g.deck.length}枚）</span>
              </span>
              <span className="row" style={{ gap: 4 }}>
                {!g.result && editing !== g.id && (
                  <>
                    <button className="btn win small" onClick={() => post("/api/match", { action: "updateGame", id: g.id, result: "win" }).then(refresh)}>勝ち</button>
                    <button className="btn loss small" onClick={() => post("/api/match", { action: "updateGame", id: g.id, result: "loss" }).then(refresh)}>負け</button>
                  </>
                )}
                <button className="btn ghost small" onClick={() => { setEditing(g.id); setDeck(g.deck); setResult(g.result); }}>直す</button>
                <button className="btn ghost small" onClick={() => confirm(`第${i + 1}試合を削除しますか？`) && post("/api/match", { action: "deleteGame", id: g.id }).then(refresh)}>削除</button>
              </span>
            </div>
          ))}
        </div>
      )}

      <div className="sticky">
        <div className="row" style={{ justifyContent: "space-between" }}>
          <b>第{gameNo}試合 相手のデッキ {deck.length}/8{editing && "（修正中）"}</b>
          {(deck.length > 0 || editing) && <button className="btn ghost small" onClick={reset}>クリア</button>}
        </div>
        <div className="slots">
          {Array.from({ length: 8 }, (_, i) =>
            deck[i] ? <CardImg key={deck[i]} k={deck[i]} onClick={() => toggle(deck[i])} /> : <div key={i} className="card empty" />,
          )}
        </div>
        {deck.length > 0 && (
          <div className="variants">
            {Array.from({ length: 8 }, (_, i) => {
              const k = deck[i];
              if (!k) return <span key={i} />;
              const c = cardByKey(k);
              const v = variantOf(k);
              // 新しく進化・ヒーローが来たカードは公式データに画像がまだないことがあるので、ボタンは常に出す（画像がないほうは薄く表示）
              const known = Boolean(c?.icon);
              return (
                <span key={i} style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                  {(
                    <button type="button" className={`${v === "evo" ? "evo" : ""} ${known && !c?.evoIcon ? "nodata" : ""}`} onClick={() => setVariant(i, "evo")}>進化</button>
                  )}
                  {(
                    <button type="button" className={`${v === "hero" ? "hero" : ""} ${known && !c?.heroIcon ? "nodata" : ""}`} onClick={() => setVariant(i, "hero")}>ヒーロー</button>
                  )}
                </span>
              );
            })}
          </div>
        )}
        <input type="search" placeholder="カード名で検索（ひらがな・カタカナ・英語）" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>

      <div className="grid">
        {ordered.map((c) => (
          <CardImg
            key={c.key}
            k={c.key}
            onClick={() => toggle(c.key)}
            dim={inDeck.has(c.key) || (match.noRepeatRule && usedElsewhere.has(c.key))}
          />
        ))}
      </div>

      <div className="row">
        <button className={`btn win big ${result === "win" ? "selected" : ""}`} onClick={() => setResult(result === "win" ? null : "win")}>自チーム勝ち</button>
        <button className={`btn loss big ${result === "loss" ? "selected" : ""}`} onClick={() => setResult(result === "loss" ? null : "loss")}>自チーム負け</button>
      </div>
      <button className="btn big" disabled={saving || deck.length === 0} onClick={save}>
        {saving ? "保存中…" : editing ? "修正を保存" : "保存してPCに送る"}
      </button>
      <p className="muted" style={{ margin: 0 }}>デッキだけ先に保存して、勝敗は後から上の「勝ち」「負け」で入れられます。</p>
      {msg && <p className="muted">{msg}</p>}
    </div>
  );
}
