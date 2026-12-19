"use client";
import { useState } from "react";
import { useSharedState, post } from "@/components/client";
import { MatchView } from "@/components/MatchView";
import { AnalysisView } from "@/components/AnalysisView";

export default function Dashboard() {
  const { state, refresh } = useSharedState();
  const [tag, setTag] = useState("");
  const [team, setTeam] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [viewTag, setViewTag] = useState<string | null>(null);

  if (!state) return <p style={{ padding: 16 }}>読み込み中…</p>;
  const shown = viewTag ?? state.match.opponentTag;
  const shownPlayer = state.players.find((p) => p.tag === shown);

  const add = async () => {
    setErr(null);
    try {
      await post("/api/players", { tag, team });
      setTag("");
      refresh();
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  return (
    <>
      <div className="top">
        <h1>CRL 相手情報</h1>
        {state.mock && <span className="badge">サンプルデータ表示中（APIキー未設定）</span>}
        <span style={{ flex: 1 }} />
        <a href="/draft">ドラフト補助</a>
        <a href="/records">選手データ・傾向分析</a>
        <a href="/input" target="_blank">スマホ入力画面を開く</a>
      </div>
      <div className="layout">
        <aside className="panel">
          <h2>登録選手</h2>
          <div className="stack" style={{ gap: 6 }}>
            <input placeholder="タグ（例 #2PP）" value={tag} onChange={(e) => setTag(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} />
            <input placeholder="チーム名（任意）" value={team} onChange={(e) => setTeam(e.target.value)} />
            <button className="btn" onClick={add} disabled={!tag.trim()}>追加</button>
            {err && <span className="err">{err}</span>}
          </div>
          <ul className="plist">
            {state.players.map((p) => (
              <li key={p.tag} className={shown === p.tag ? "active" : ""} onClick={() => setViewTag(p.tag)}>
                <span>
                  {p.name ?? p.tag}
                  <br />
                  <span className="muted" style={{ fontSize: 11 }}>#{p.tag}{p.team ? ` ・${p.team}` : ""}</span>
                </span>
                <span className="row" style={{ gap: 4 }}>
                  {state.match.opponentTag === p.tag ? (
                    <span className="cur">対戦中</span>
                  ) : (
                    <button className="btn ghost small" onClick={(e) => { e.stopPropagation(); post("/api/match", { action: "setOpponent", tag: p.tag }).then(refresh); setViewTag(null); }}>
                      対戦相手に
                    </button>
                  )}
                  <button className="btn ghost small" title="削除" onClick={(e) => { e.stopPropagation(); if (confirm(`${p.name ?? p.tag} を削除しますか？`)) fetch(`/api/players?tag=${p.tag}`, { method: "DELETE" }).then(refresh); }}>×</button>
                </span>
              </li>
            ))}
          </ul>
          {state.players.length === 0 && <p className="muted">試合前に相手チームの選手タグを登録してください。</p>}
        </aside>
        <main className="stack">
          <MatchView match={state.match} players={state.players} onChange={refresh} />
          {shown && <AnalysisView key={shown} tag={shown} title={shownPlayer?.name ?? "#" + shown} />}
        </main>
      </div>
    </>
  );
}
