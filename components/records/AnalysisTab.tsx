"use client";
import { useMemo, useState } from "react";
import { CardImg, Deck } from "@/components/CardImg";
import { pct } from "@/components/client";
import type { MatchKind } from "@/lib/records";
import { archetypeLabel, archetypeOf, gamesOf, report, winRate, type DeckTally, type Tally } from "@/lib/recordAnalysis";
import { playerLabel, SIDE_LABEL, KIND_LABEL, type RecordsState } from "./useRecords";

const MIN_GAMES = 3; // これ未満の勝率は参考値として薄く出す（推測の閾値）

export function AnalysisTab({ db }: { db: RecordsState }) {
  const players = db.players.filter((p) => db.matches.some((m) => m.ourTag === p.tag || m.oppTag === p.tag));
  const [tag, setTag] = useState<string | null>(null);
  const [kinds, setKinds] = useState<MatchKind[]>(["practice", "tournament"]);
  const shown = tag ?? players.find((p) => p.side === "own")?.tag ?? players[0]?.tag ?? null;
  const r = useMemo(() => (shown ? report(gamesOf(db, shown, kinds)) : null), [db, shown, kinds]);
  const kindKey = kinds.join(",");

  return (
    <div className="layout">
      <aside className="panel">
        <h2>選手</h2>
        {players.length === 0 && <p className="muted">記録がある選手がまだいません。</p>}
        <ul className="plist">
          {players.map((p) => (
            <li key={p.tag} className={shown === p.tag ? "active" : ""} onClick={() => setTag(p.tag)}>
              <span>{p.name ?? p.tag}<br /><span className="muted" style={{ fontSize: 11 }}>{SIDE_LABEL[p.side]}{p.team ? ` ・${p.team}` : ""}</span></span>
            </li>
          ))}
        </ul>
      </aside>
      <main className="stack">
        {shown && r && (
          <>
            <section className="panel">
              <div className="row" style={{ justifyContent: "space-between" }}>
                <h2 style={{ margin: 0 }}>{playerLabel(db, shown)}</h2>
                <div className="chips">
                  {([["practice", "tournament"], ["practice"], ["tournament"]] as MatchKind[][]).map((k) => (
                    <button key={k.join()} className={`chip ${kindKey === k.join(",") ? "on" : ""}`} onClick={() => setKinds(k)}>
                      {k.length === 2 ? "練習と大会" : `${KIND_LABEL[k[0]]}だけ`}
                    </button>
                  ))}
                </div>
              </div>
              <div className="stats" style={{ marginTop: 10 }}>
                <div className="stat"><b>{r.matchWins}勝{r.matchLosses}敗</b><span className="muted">デュエル（{r.matches}回）・勝率 {pct(r.matchWins + r.matchLosses ? r.matchWins / (r.matchWins + r.matchLosses) : null)}</span></div>
                <div className="stat"><b>{r.wins}勝{r.decided - r.wins}敗</b><span className="muted">試合（{r.games}試合）</span></div>
                <div className="stat"><b>{pct(r.decided ? r.wins / r.decided : null)}</b><span className="muted">試合の勝率</span></div>
              </div>
            </section>

            <section className="panel">
              <h2>カード採用率</h2>
              <p className="muted" style={{ marginTop: -4 }}>デッキを記録した試合のうち、そのカードを入れた割合。右は採用率 / 勝率（試合数）。</p>
              <div className="bars">
                {r.cards.slice(0, 24).map((c) => {
                  const total = Math.max(1, r.played);
                  return (
                    <div key={c.key} className="bar">
                      <CardImg k={c.key} size={34} />
                      <div className="track"><div className="fill" style={{ width: `${(c.games / total) * 100}%` }} /></div>
                      <span className="nums">{pct(c.games / total)} / {pct(winRate(c))}（{c.games}）</span>
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="panel">
              <h2>よく使うデッキ</h2>
              {r.decks.length === 0 && <p className="muted">8枚そろったデッキの記録がありません。</p>}
              <table>
                <tbody>
                  {r.decks.slice(0, 8).map((d) => (
                    <tr key={d.key}>
                      <td><Deck cards={d.deck} size={30} /></td>
                      <td className="muted">{d.games}回</td>
                      <td><Rate t={d} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>

            <section className="panel">
              <h2>デッキの型ごとの強みと弱み</h2>
              <p className="muted" style={{ marginTop: -4 }}>型は勝ち筋カードで自動判定。勝ち筋カードがないデッキは、一番重いユニットの名前で表示します。きつかった・刺さったカードは記録した選手側の入力から集計します。</p>
              <table>
                <thead>
                  <tr><th>型</th><th>試合</th><th>勝率</th><th>きつかった相手カード</th><th>刺さった自分のカード</th><th>相手の型ごと</th></tr>
                </thead>
                <tbody>
                  {r.archetypes.map((a) => (
                    <tr key={a.key}>
                      <td><b>{archetypeLabel(a.key)}</b></td>
                      <td>{a.games}</td>
                      <td><Rate t={a} /></td>
                      <td><Counts xs={a.hard} /></td>
                      <td><Counts xs={a.strong} /></td>
                      <td style={{ fontSize: 12 }}>{a.vs.slice(0, 4).map((v) => <div key={v.key}>{archetypeLabel(v.key)}: <Rate t={v} /></div>)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <NoWinCon title="勝ち筋カードがないデッキの内訳（この選手）" xs={r.noWinCon.mine} />
              <NoWinCon title="勝ち筋カードがないデッキの内訳（相手）" xs={r.noWinCon.opp} />
            </section>

            <section className="panel">
              <h2>ピックの流れ</h2>
              <h3>デュエルの1戦目・2戦目・3戦目ごとの合計</h3>
              <p className="muted" style={{ marginTop: -4 }}>全デュエルを何戦目かでまとめた成績と、出した型・よく入れたカード（数字は回数）。</p>
              <table>
                <thead><tr><th>何戦目</th><th>試合</th><th>勝敗</th><th>出した型</th><th>よく入れたカード</th></tr></thead>
                <tbody>
                  {r.byGameNo.map((g) => (
                    <tr key={g.n}>
                      <td style={{ width: 60 }}><b>{g.n}戦目</b></td>
                      <td>{g.games}</td>
                      <td style={{ whiteSpace: "nowrap" }}><Rate t={{ key: "", games: g.games, wins: g.wins, decided: g.decided }} /></td>
                      <td><ArchList xs={g.archs} /></td>
                      <td>{g.cards.length ? <div className="deck">{g.cards.slice(0, 8).map((c) => <CardImg key={c.key} k={c.key} size={28} badge={String(c.games)} />)}</div> : <span className="muted">-</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <h3>勝った直後 / 負けた直後に出した型</h3>
              <table>
                <tbody>
                  <tr><td style={{ width: 70 }}>勝った後</td><td><ArchList xs={r.afterWin} /></td></tr>
                  <tr><td>負けた後</td><td><ArchList xs={r.afterLoss} /></td></tr>
                  <tr><td>最終戦</td><td><ArchList xs={r.decider} /></td></tr>
                </tbody>
              </table>
              <h3>勝ち筋カードを何戦目に使ったか</h3>
              <table>
                <thead><tr><th>カード</th>{r.byGameNo.map((g) => <th key={g.n}>{g.n}戦目</th>)}</tr></thead>
                <tbody>
                  {r.winConByGame.slice(0, 10).map((w) => (
                    <tr key={w.key}>
                      <td><CardImg k={w.key} size={30} /></td>
                      {w.byN.slice(0, r.byGameNo.length).map((c, i) => <td key={i} className={c ? "" : "muted"}>{c || "-"}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          </>
        )}
      </main>
    </div>
  );
}

function Rate({ t }: { t: Tally }) {
  const r = winRate(t);
  return <span className={t.decided < MIN_GAMES ? "muted" : r !== null && r >= 0.5 ? "res-win" : "res-loss"}>{pct(r)}<span className="muted">（{t.wins}-{t.decided - t.wins}）</span></span>;
}
function NoWinCon({ title, xs }: { title: string; xs: DeckTally[] }) {
  if (!xs.length) return null;
  return (
    <details style={{ marginTop: 10 }}>
      <summary style={{ cursor: "pointer" }}>{title}: {xs.reduce((a, x) => a + x.games, 0)}試合</summary>
      <table>
        <thead><tr><th>表示名</th><th>デッキ</th><th>試合</th><th>この選手の勝率</th></tr></thead>
        <tbody>
          {xs.map((x) => (
            <tr key={x.key}>
              <td><b>{archetypeLabel(archetypeOf(x.deck))}</b></td>
              <td><Deck cards={x.deck} size={30} /></td>
              <td>{x.games}</td>
              <td><Rate t={x} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}
function Counts({ xs }: { xs: { key: string; count: number }[] }) {
  if (!xs.length) return <span className="muted">-</span>;
  return <div className="deck">{xs.slice(0, 5).map((x) => <CardImg key={x.key} k={x.key} size={28} badge={String(x.count)} />)}</div>;
}
function ArchList({ xs }: { xs: Tally[] }) {
  if (!xs.length) return <span className="muted">-</span>;
  return <span>{xs.slice(0, 5).map((a) => <span key={a.key} style={{ marginRight: 12 }}>{archetypeLabel(a.key)} <span className="muted">{a.games}回</span> <Rate t={a} /></span>)}</span>;
}
