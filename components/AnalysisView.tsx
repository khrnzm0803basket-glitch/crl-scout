"use client";
import { useState } from "react";
import { useAnalysis, pct, typeLabel } from "./client";
import { CardImg, Deck } from "./CardImg";

export function AnalysisView({ tag, title }: { tag: string; title: string }) {
  const [types, setTypes] = useState<string[]>([]);
  const { data, error, loading, reload } = useAnalysis(tag, types);
  const allTypes = data?.types ?? [];
  const toggle = (t: string) => setTypes((xs) => (xs.includes(t) ? xs.filter((x) => x !== t) : [...xs, t]));

  return (
    <div className="panel">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <h2>{title} の直近の対戦</h2>
        <button className="btn ghost small" onClick={reload} disabled={loading}>
          {loading ? "取得中…" : "APIから再取得"}
        </button>
      </div>
      {error && <p className="err">{error}</p>}
      {data && (
        <>
          <div className="chips" style={{ marginBottom: 10 }}>
            <button className={`chip ${types.length === 0 ? "on" : ""}`} onClick={() => setTypes([])}>すべて</button>
            {(types.length ? [...new Set([...allTypes, ...types])] : allTypes).map((t) => (
              <button key={t} className={`chip ${types.includes(t) ? "on" : ""}`} onClick={() => toggle(t)}>
                {typeLabel(t)}
              </button>
            ))}
          </div>
          <div className="stats">
            <div className="stat"><span className="muted">対戦数</span><b>{data.total}</b></div>
            <div className="stat"><span className="muted">勝率</span><b>{pct(data.winRate)}</b></div>
            <div className="stat"><span className="muted">勝敗</span><b>{data.wins}-{data.total - data.wins}</b></div>
          </div>

          <h3>よく使うカード（使用率／そのカードを入れた時の勝率）</h3>
          <div className="bars">
            {data.cardUsage.slice(0, 24).map((c) => (
              <div className="bar" key={c.key}>
                <CardImg k={c.key} size={36} />
                <div className="track"><div className="fill" style={{ width: pct(c.rate) }} /></div>
                <div className="nums">{pct(c.rate)} / {pct(c.winRate)}</div>
              </div>
            ))}
          </div>

          <h3>最近のデッキ</h3>
          <table>
            <thead>
              <tr><th>日時</th><th>種類</th><th>結果</th><th>デッキ</th><th>平均</th></tr>
            </thead>
            <tbody>
              {data.battles.map((b, i) => (
                <tr key={i}>
                  <td className="muted">{new Date(b.time).toLocaleString("ja-JP", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })}</td>
                  <td>{typeLabel(b.type)}</td>
                  <td className={b.result === "win" ? "res-win" : b.result === "loss" ? "res-loss" : ""}>
                    {b.result === "win" ? "勝" : b.result === "loss" ? "負" : "分"} {b.crowns}
                  </td>
                  <td><Deck cards={b.deck} size={34} /></td>
                  <td className="muted">{b.avgElixir ?? "-"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </div>
  );
}
