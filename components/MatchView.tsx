"use client";
import { useEffect, useRef, useState } from "react";
import type { Match, Player } from "@/lib/types";
import { useAnalysis, post } from "./client";
import { CardImg, Deck } from "./CardImg";
import { avgElixir, baseKey } from "@/lib/cards";

export function MatchView({ match, players, onChange }: { match: Match; players: Player[]; onChange: () => void }) {
  const opp = players.find((p) => p.tag === match.opponentTag);
  const { data } = useAnalysis(match.opponentTag);
  const used = new Set(match.games.flatMap((g) => g.deck.map(baseKey)));
  const wins = match.games.filter((g) => g.result === "win").length;
  const losses = match.games.filter((g) => g.result === "loss").length;

  // 新しい試合が入ったら光らせる
  const [flashId, setFlashId] = useState<string | null>(null);
  const prevCount = useRef(match.games.length);
  useEffect(() => {
    if (match.games.length > prevCount.current) setFlashId(match.games[match.games.length - 1].id);
    prevCount.current = match.games.length;
  }, [match.games]);

  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const fetchResult = async (gameId: string) => {
    setBusy(gameId);
    setMsg(null);
    try {
      await post("/api/match/fetch-result", { gameId });
      onChange();
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="panel">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <h2>
          現在の対戦：{opp ? `${opp.name ?? opp.tag}${opp.team ? `（${opp.team}）` : ""}` : <span className="muted">相手未選択</span>}
        </h2>
        <div className="row">
          <span>自チーム <b className="res-win">{wins}</b> - <b className="res-loss">{losses}</b></span>
          <label className="row muted" style={{ gap: 4 }}>
            <input type="checkbox" checked={match.noRepeatRule} onChange={(e) => post("/api/match", { action: "setRule", noRepeatRule: e.target.checked }).then(onChange)} />
            使用済みカードは使えないルール
          </label>
          <button className="btn ghost small" onClick={() => confirm("この対戦を終えて新しい対戦にしますか？") && post("/api/match", { action: "newMatch" }).then(onChange)}>
            新しい対戦へ
          </button>
        </div>
      </div>

      {match.games.length === 0 && <p className="muted">スマホの入力画面で相手のデッキを入れると、ここに表示されます。</p>}
      {match.games.map((g, i) => (
        <div key={g.id} className={`game ${flashId === g.id ? "flash" : ""}`}>
          <div>
            <b>第{i + 1}試合</b>
            <div className={g.result === "win" ? "res-win" : g.result === "loss" ? "res-loss" : "muted"}>
              {g.result === "win" ? "勝ち" : g.result === "loss" ? "負け" : "結果未入力"}
              {g.ourCrowns !== undefined && g.oppCrowns !== undefined && ` ${g.ourCrowns}-${g.oppCrowns}`}
            </div>
          </div>
          <div>
            <Deck cards={g.deck} size={46} />
            <span className="muted">平均エリクサー {avgElixir(g.deck) ?? "-"}</span>
          </div>
          <div className="stack" style={{ gap: 4 }}>
            <span className="muted" style={{ fontSize: 11 }}>{g.source === "api" ? "API取得済み" : "手入力"}</span>
            <button className="btn ghost small" disabled={busy === g.id || !match.opponentTag} onClick={() => fetchResult(g.id)}>
              {busy === g.id ? "取得中…" : "APIで補完"}
            </button>
          </div>
        </div>
      ))}
      {msg && <p className="err">{msg}</p>}

      {match.noRepeatRule && data && (
        <>
          <h3>相手がよく使うカードのうち、まだ使えるもの（使用済みは暗く表示）</h3>
          <div className="deck">
            {data.cardUsage.slice(0, 24).map((c) => (
              <CardImg key={c.key} k={c.key} size={44} dim={used.has(c.key)} badge={`${Math.round(c.rate * 100)}%`} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
