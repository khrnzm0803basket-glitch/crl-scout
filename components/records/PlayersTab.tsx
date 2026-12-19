"use client";
import { useState } from "react";
import { Deck } from "@/components/CardImg";
import type { PlayerSide } from "@/lib/records";
import type { ImportGroup } from "@/app/api/records/battles/route";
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
  const importGroup = async (g: ImportGroup) => {
    const fresh = g.battles.filter((b) => !b.imported);
    try {
      if (!db.players.some((p) => p.tag === g.oppTag)) await act({ action: "addPlayer", tag: g.oppTag, side: "opponent", name: g.oppName });
      await act({
        action: "createMatch",
        ourTag: tag,
        oppTag: g.oppTag,
        kind: "practice",
        format: fresh.length > 3 ? 5 : 3,
        date: new Date(Date.parse(fresh[0].battleTime) + 9 * 3600_000).toISOString().slice(0, 10),
        status: "done",
        games: fresh.map((b) => ({
          ourDeck: b.ourDeck,
          oppDeck: b.oppDeck,
          ourCrowns: b.ourCrowns,
          oppCrowns: b.oppCrowns,
          result: b.ourCrowns > b.oppCrowns ? "win" : b.ourCrowns < b.oppCrowns ? "loss" : null,
          source: "api",
          battleTime: b.battleTime,
        })),
      });
      refresh();
      load();
    } catch (e) {
      setErr((e as Error).message);
    }
  };
  const name = db.players.find((p) => p.tag === tag)?.name ?? "#" + tag;
  return (
    <section className="panel">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <h2 style={{ margin: 0 }}>{name} のクラン内フレバトを取り込む</h2>
        <button className="btn small" onClick={load} disabled={loading}>{loading ? "取得中…" : groups ? "読み直す" : "バトルログを読む"}</button>
      </div>
      <p className="muted">公式APIのバトルログ（直近25戦程度）から、クランメイト戦とフレンド戦を同じ相手ごとにまとめて出します。30分以内に続けて戦った試合を1マッチとみなします。</p>
      {err && <p className="err">{err}</p>}
      {groups?.length === 0 && <p className="muted">対象の対戦がありません。</p>}
      {groups?.map((g) => {
        const fresh = g.battles.filter((b) => !b.imported).length;
        return (
          <div key={g.battles[0].battleTime} className="game" style={{ gridTemplateColumns: "1fr auto" }}>
            <div className="stack" style={{ gap: 4 }}>
              <b>vs {g.oppName} <span className="muted">#{g.oppTag} ・{new Date(g.battles[0].battleTime).toLocaleString("ja-JP", { timeZone: "Asia/Tokyo" })} ・{g.battles.length}試合</span></b>
              {g.battles.map((b) => (
                <div key={b.battleTime} className="row" style={{ gap: 6, opacity: b.imported ? 0.4 : 1 }}>
                  <span className={b.ourCrowns > b.oppCrowns ? "res-win" : "res-loss"} style={{ width: 36 }}>{b.ourCrowns}-{b.oppCrowns}</span>
                  <Deck cards={b.ourDeck} size={26} />
                  <span className="muted">vs</span>
                  <Deck cards={b.oppDeck} size={26} />
                </div>
              ))}
            </div>
            {fresh > 0 ? <button className="btn small" onClick={() => importGroup(g)}>取り込む（{fresh}試合）</button> : <span className="muted">取り込み済み</span>}
          </div>
        );
      })}
    </section>
  );
}
