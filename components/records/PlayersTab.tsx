"use client";
import { useState } from "react";
import { Deck } from "@/components/CardImg";
import type { PlayerSide } from "@/lib/records";
import type { ImportBattle, ImportGroup } from "@/app/api/records/battles/route";
import { act, SIDE_LABEL, type RecordsState } from "./useRecords";

export function PlayersTab({ db, refresh }: { db: RecordsState; refresh: () => void }) {
  const [tag, setTag] = useState("");
  const [side, setSide] = useState<PlayerSide>("own");
  const [team, setTeam] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [importFor, setImportFor] = useState<string | null>(null);
  const add = async () => {
    setErr(null);
    try {
      await act({ action: "addPlayer", tag, side, team });
      setTag("");
      setTeam("");
      refresh();
    } catch (e) {
      setErr((e as Error).message);
    }
  };
  const groups: PlayerSide[] = ["own", "pro", "opponent"];
  return (
    <div className="layout">
      <aside className="panel stack" style={{ gap: 6 }}>
        <h2>選手を登録</h2>
        <input placeholder="タグ（例 #2PP）" value={tag} onChange={(e) => setTag(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} />
        <input placeholder="チーム名（任意）" value={team} onChange={(e) => setTeam(e.target.value)} />
        <div className="chips">
          {groups.map((s) => <button key={s} className={`chip ${side === s ? "on" : ""}`} onClick={() => setSide(s)}>{SIDE_LABEL[s]}</button>)}
        </div>
        <button className="btn" onClick={add} disabled={!tag.trim()}>登録</button>
        {err && <span className="err">{err}</span>}
        <p className="muted" style={{ margin: 0 }}>担当: 自分が見ている選手 / プロ: 傾向を追う選手 / 相手: 練習相手など</p>
      </aside>
      <main className="stack">
        {groups.map((s) => (
          <section key={s} className="panel">
            <h2>{SIDE_LABEL[s]}選手</h2>
            {db.players.filter((p) => p.side === s).length === 0 && <p className="muted">いません</p>}
            <ul className="plist">
              {db.players.filter((p) => p.side === s).map((p) => (
                <li key={p.tag} style={{ cursor: "default" }}>
                  <span>
                    {p.name ?? p.tag}
                    <br />
                    <span className="muted" style={{ fontSize: 11 }}>#{p.tag}{p.team ? ` ・${p.team}` : ""}</span>
                  </span>
                  <span className="row" style={{ gap: 4 }}>
                    <button className="btn ghost small" onClick={() => setImportFor(importFor === p.tag ? null : p.tag)}>練習を取り込む</button>
                    <button className="btn ghost small" title="削除" onClick={() => confirm(`${p.name ?? p.tag} を削除しますか？（記録は残ります）`) && act({ action: "removePlayer", tag: p.tag }).then(refresh)}>×</button>
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ))}
        {importFor && <ImportPanel key={importFor} db={db} tag={importFor} refresh={refresh} />}
      </main>
    </div>
  );
}

function ImportPanel({ db, tag, refresh }: { db: RecordsState; tag: string; refresh: () => void }) {
  const [groups, setGroups] = useState<ImportGroup[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const load = async () => {
    setLoading(true);
    setErr(null);
    try {
      const res = await fetch(`/api/records/battles?tag=${tag}`, { cache: "no-store" });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error);
      setGroups(j.groups);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setLoading(false);
    }
  };
  const importDuel = async (g: ImportGroup, duel: ImportBattle[]) => {
    const fresh = duel.filter((b) => !b.imported && !b.excluded);
    if (fresh.length === 0) return;
    if (!db.players.some((p) => p.tag === g.oppTag)) await act({ action: "addPlayer", tag: g.oppTag, side: "opponent", name: g.oppName });
    await act({
      action: "createMatch",
      ourTag: tag,
      oppTag: g.oppTag,
      kind: "practice",
      format: 3,
      date: new Date(Date.parse(fresh[0].battleTime) + 9 * 3600_000).toISOString().slice(0, 10),
      status: "done",
      games: fresh.map((b) => ({
        ourDeck: b.ourDeck,
        oppDeck: b.oppDeck,
        ourCrowns: b.ourCrowns,
        oppCrowns: b.oppCrowns,
        result: gameResult(b),
        source: "api",
        battleTime: b.battleTime,
      })),
    });
  };
  const run = async (fn: () => Promise<void>) => {
    setErr(null);
    try {
      await fn();
    } catch (e) {
      setErr((e as Error).message);
    }
    refresh();
    load();
  };
  const name = db.players.find((p) => p.tag === tag)?.name ?? "#" + tag;
  const all = groups?.flatMap((g) => g.duels) ?? [];
  const total = duelTotals(all);
  const freshDuels = groups?.flatMap((g) => g.duels.filter((d) => counted(d).length === 3 && counted(d).some((b) => !b.imported)).map((d) => [g, d] as const)) ?? [];
  const mark = (b: ImportBattle, change: { excluded?: boolean; duelStart?: boolean }) => run(() => act({ action: "markBattle", tag, battleTime: b.battleTime, ...change }));
  return (
    <section className="panel">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <h2 style={{ margin: 0 }}>{name} のクラン内フレバトを取り込む</h2>
        <span className="row" style={{ gap: 6 }}>
          {freshDuels.length > 1 && (
            <button className="btn small" onClick={() => run(async () => { for (const [g, d] of freshDuels) await importDuel(g, d); })}>
              3試合そろったデュエルをまとめて取り込む（{freshDuels.length}）
            </button>
          )}
          <button className="btn small ghost" onClick={load} disabled={loading}>{loading ? "取得中…" : groups ? "読み直す" : "バトルログを読む"}</button>
        </span>
      </div>
      <p className="muted">公式APIのバトルログ（直近25戦程度）から、クランメイト戦とフレンド戦を出します。同じ相手と30分以内に続けて戦った試合を古い順に3試合ずつ区切り、1デュエル（BO3）として数えます。リマッチなどで数えない試合は「外す」、区切りがずれたら「ここから次のデュエル」で直せます（取り込む前に直してください）。</p>
      {groups && groups.length > 0 && (
        <div className="stats" style={{ marginBottom: 10 }}>
          <div className="stat"><b>{total.duelW}勝{total.duelL}敗</b><span className="muted">デュエル（{total.duels}回{total.partial ? `、うち途中${total.partial}` : ""}）</span></div>
          <div className="stat"><b>{total.gameW}勝{total.gameL}敗</b><span className="muted">試合（{total.games}試合）</span></div>
        </div>
      )}
      {err && <p className="err">{err}</p>}
      {groups?.length === 0 && <p className="muted">対象の対戦がありません。</p>}
      {groups?.map((g) => {
        const t = duelTotals(g.duels);
        return (
          <div key={g.battles[0].battleTime} className="stack" style={{ gap: 6, marginBottom: 14 }}>
            <b>
              vs {g.oppName} <span className="muted">#{g.oppTag} ・{new Date(g.battles[0].battleTime).toLocaleString("ja-JP", { timeZone: "Asia/Tokyo" })} ・{g.battles.length}試合</span>
              {"　"}デュエル {t.duelW}勝{t.duelL}敗 <span className="muted">（試合 {t.gameW}勝{t.gameL}敗）</span>
            </b>
            {g.duels.map((d, i) => {
              const s = duelScore(d);
              const fresh = d.filter((b) => !b.imported && !b.excluded).length;
              const n = counted(d).length;
              return (
                <div key={d[0].battleTime} className="game" style={{ gridTemplateColumns: "90px 1fr auto" }}>
                  <div>
                    <b>デュエル{i + 1}</b>
                    <br />
                    <span className={s.result === "win" ? "res-win" : s.result === "loss" ? "res-loss" : "muted"}>
                      {s.result === "win" ? "勝ち" : s.result === "loss" ? "負け" : "未決"} {s.w}-{s.l}
                    </span>
                    {n < 3 && <><br /><span className="muted" style={{ fontSize: 11 }}>途中（{n}/3試合）</span></>}
                  </div>
                  <div className="stack" style={{ gap: 4 }}>
                    {d.map((b, j) => (
                      <div key={b.battleTime} className="row" style={{ gap: 6, opacity: b.imported || b.excluded ? 0.4 : 1 }}>
                        <span className={b.excluded ? "muted" : b.ourCrowns > b.oppCrowns ? "res-win" : "res-loss"} style={{ width: 36, textDecoration: b.excluded ? "line-through" : undefined }}>{b.ourCrowns}-{b.oppCrowns}</span>
                        <Deck cards={b.ourDeck} size={26} />
                        <span className="muted">vs</span>
                        <Deck cards={b.oppDeck} size={26} />
                        {b.excluded && <span className="muted" style={{ fontSize: 11 }}>外した試合</span>}
                        {!b.imported && (
                          <span className="row" style={{ gap: 4, marginLeft: "auto" }}>
                            <button className="btn ghost small" onClick={() => mark(b, { excluded: !b.excluded })}>{b.excluded ? "戻す" : "外す"}</button>
                            {!b.excluded && b.duelStart && <button className="btn ghost small" onClick={() => mark(b, { duelStart: false })}>区切りを消す</button>}
                            {!b.excluded && !b.duelStart && j > 0 && <button className="btn ghost small" onClick={() => mark(b, { duelStart: true })}>ここから次のデュエル</button>}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                  {fresh > 0 ? (
                    <button className="btn small" onClick={() => run(() => importDuel(g, d))}>取り込む{n < 3 ? "（途中）" : ""}</button>
                  ) : (
                    <span className="muted">取り込み済み</span>
                  )}
                </div>
              );
            })}
          </div>
        );
      })}
    </section>
  );
}

function gameResult(b: ImportBattle): "win" | "loss" | null {
  return b.ourCrowns > b.oppCrowns ? "win" : b.ourCrowns < b.oppCrowns ? "loss" : null;
}

/** 外した試合を除いた、数える試合 */
const counted = (d: ImportBattle[]) => d.filter((b) => !b.excluded);

/** デュエル1回分のスコア。2勝した側が勝ち（BO3） */
function duelScore(all: ImportBattle[]) {
  const d = counted(all);
  const w = d.filter((b) => gameResult(b) === "win").length;
  const l = d.filter((b) => gameResult(b) === "loss").length;
  const result: "win" | "loss" | null = w >= 2 ? "win" : l >= 2 ? "loss" : null;
  return { w, l, result };
}

function duelTotals(duels: ImportBattle[][]) {
  let count = 0, duelW = 0, duelL = 0, gameW = 0, gameL = 0, games = 0, partial = 0;
  for (const all of duels) {
    const d = counted(all);
    if (d.length === 0) continue;
    count++;
    const s = duelScore(d);
    if (s.result === "win") duelW++;
    else if (s.result === "loss") duelL++;
    if (d.length < 3) partial++;
    gameW += s.w;
    gameL += s.l;
    games += d.length;
  }
  return { duels: count, duelW, duelL, gameW, gameL, games, partial };
}
