"use client";
// ドラフト補助：保存した練習・大会の記録から採用率を出し、マッチ内の残りカードで組めるデッキを並べる
import { useCallback, useEffect, useMemo, useState } from "react";
import { CardImg, Deck } from "./CardImg";
import { pct } from "./client";
import { conflicts, findCombos, gamesLeft, playerUsage, usedInMatch, type DraftMatch, type KindFilter, type Usage } from "@/lib/draft";
import { cardName, sortByRarity } from "@/lib/cards";

type RecordPlayer = { tag: string; name?: string; team?: string };
type Records = { players: RecordPlayer[]; matches: DraftMatch[] };

const KIND_LABEL: Record<KindFilter, string> = { all: "練習と大会", practice: "練習だけ", tournament: "大会だけ" };

function useRecords(intervalMs = 3000) {
  const [data, setData] = useState<Records | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/records", { cache: "no-store" });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error ?? "記録の読み込みに失敗しました");
      setData(j);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);
  useEffect(() => {
    load();
    const id = setInterval(load, intervalMs);
    return () => clearInterval(id);
  }, [load, intervalMs]);
  return { data, error };
}

export function DraftView() {
  const { data, error } = useRecords();
  const [matchId, setMatchId] = useState<string | null>(null);
  const [kind, setKind] = useState<KindFilter>("all");

  const matches = useMemo(
    () => [...(data?.matches ?? [])].sort((a, b) => (b.updatedAt ?? b.date).localeCompare(a.updatedAt ?? a.date)),
    [data],
  );
  // 既定は試合中のマッチ（なければ最新）
  const match = matches.find((m) => m.id === matchId) ?? matches.find((m) => m.status === "live") ?? matches[0];
  const name = (tag: string) => {
    const p = data?.players.find((p) => p.tag === tag);
    return p?.name ?? `#${tag}`;
  };

  if (error && !data) return <p className="err" style={{ padding: 16 }}>{error}</p>;
  if (!data) return <p style={{ padding: 16 }}>読み込み中…</p>;
  if (!match) return <p className="muted" style={{ padding: 16 }}>まだ記録がありません。練習か大会のマッチを入力すると、ここに表示されます。</p>;

  const used = usedInMatch(match);
  const wins = match.games.filter((g) => g.result === "win").length;
  const losses = match.games.filter((g) => g.result === "loss").length;
  const left = gamesLeft(match.format, wins, losses);

  return (
    <div className="stack" style={{ padding: 16 }}>
      <div className="panel">
        <div className="row" style={{ justifyContent: "space-between" }}>
          <div className="row">
            <select value={match.id} onChange={(e) => setMatchId(e.target.value)}>
              {matches.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.status === "live" ? "【試合中】" : ""}
                  {m.date.slice(0, 10)} {m.kind === "tournament" ? "大会" : "練習"} {name(m.ourTag)} vs {name(m.oppTag)}
                </option>
              ))}
            </select>
            <span>BO{match.format}</span>
            <span>
              自チーム <b className="res-win">{wins}</b> - <b className="res-loss">{losses}</b>
            </span>
            <span className="muted">{left > 0 ? `残り最大${left}試合` : "決着済み"}</span>
          </div>
          <div className="chips">
            <span className="muted">採用率の集計：</span>
            {(Object.keys(KIND_LABEL) as KindFilter[]).map((k) => (
              <button key={k} className={`chip ${kind === k ? "on" : ""}`} onClick={() => setKind(k)}>
                {KIND_LABEL[k]}
              </button>
            ))}
          </div>
        </div>
        {match.games.map((g, i) => (
          <div key={i} className="draft-game">
            <b>第{i + 1}試合</b>
            <span className={g.result === "win" ? "res-win" : g.result === "loss" ? "res-loss" : "muted"}>
              {g.result === "win" ? "勝ち" : g.result === "loss" ? "負け" : "結果なし"}
            </span>
            <Deck cards={sortByRarity(g.ourDeck ?? [])} size={36} />
            <span className="muted">vs</span>
            <Deck cards={sortByRarity(g.oppDeck ?? [])} size={36} />
          </div>
        ))}
      </div>

      <div className="draft-cols">
        <SideView title={`自分：${name(match.ourTag)}`} usage={playerUsage(data.matches, match.ourTag, kind)} used={used.our} left={left} />
        <SideView title={`相手：${name(match.oppTag)}`} usage={playerUsage(data.matches, match.oppTag, kind)} used={used.opp} left={left} />
      </div>
    </div>
  );
}

function SideView({ title, usage, used, left }: { title: string; usage: Usage; used: Set<string>; left: number }) {
  const ready = usage.decks.filter((d) => conflicts(d.deck, used).length === 0);
  const swap = usage.decks
    .map((d) => ({ d, c: conflicts(d.deck, used) }))
    .filter(({ c }) => c.length > 0 && c.length <= 2);
  const combos = left > 1 ? findCombos(usage.decks, used, left, 3) : [];

  return (
    <div className="panel">
      <h2>{title}</h2>
      <p className="muted" style={{ margin: 0 }}>記録 {usage.total}戦 ・ 勝率 {pct(usage.total ? usage.wins / usage.total : null)}</p>

      <h3>このマッチで使用済み（{used.size}枚）</h3>
      <div className="deck">
        {sortByRarity([...used]).map((k) => <CardImg key={k} k={k} size={36} />)}
        {used.size === 0 && <span className="muted">まだありません</span>}
      </div>

      <h3>採用率が高いカード（使用済みは暗く表示）</h3>
      <div className="deck">
        {usage.cards.slice(0, 24).map((c) => (
          <CardImg key={c.key} k={c.key} size={44} dim={used.has(c.key)} badge={pct(c.rate)} />
        ))}
        {usage.cards.length === 0 && <span className="muted">記録がありません</span>}
      </div>

      <h3>まだ組めるデッキ（採用回数の多い順）</h3>
      {ready.slice(0, 6).map((d) => (
        <div key={d.id} className="draft-deck">
          <Deck cards={sortByRarity(d.deck)} size={38} />
          <span className="muted">{d.count}回 ・ 勝率 {pct(d.wins / d.count)}</span>
        </div>
      ))}
      {ready.length === 0 && <p className="muted">そのまま組めるデッキはありません</p>}

      {swap.length > 0 && (
        <>
          <h3>1〜2枚の入れ替えで組めるデッキ</h3>
          {swap.slice(0, 4).map(({ d, c }) => (
            <div key={d.id} className="draft-deck">
              <Deck cards={sortByRarity(d.deck)} size={38} />
              <span className="muted">
                {d.count}回 ・ 使用済み：<span className="res-loss">{c.map(cardName).join("、")}</span>
              </span>
            </div>
          ))}
        </>
      )}

      {left > 1 && (
        <>
          <h3>残り{left}試合分、カードが被らない組み合わせ</h3>
          {combos.map((co, i) => (
            <div key={i} className="draft-combo">
              {co.decks.map((d) => (
                <div key={d.id} className="draft-deck">
                  <Deck cards={sortByRarity(d.deck)} size={32} />
                  <span className="muted">{d.count}回</span>
                </div>
              ))}
            </div>
          ))}
          {combos.length === 0 && <p className="muted">記録にあるデッキだけでは組み合わせが見つかりません</p>}
        </>
      )}
    </div>
  );
}
