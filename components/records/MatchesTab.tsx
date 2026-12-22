"use client";
import { useEffect, useMemo, useState } from "react";
import { Deck } from "@/components/CardImg";
import { baseKey, cardName } from "@/lib/cards";
import { matchScore, type MatchKind, type RecordGame, type RecordMatch } from "@/lib/records";
import { act, playerLabel, KIND_LABEL, type RecordsState } from "./useRecords";
import { DeckPicker, CardChooser } from "./DeckPicker";
import { ResultButtons } from "./ResultButtons";
import { duplicateMatchIds, pairKey } from "@/lib/dupes";

/** 並べ替え用の時刻。APIの対戦時刻があればそれ、なければ日付と作成時刻 */
const whenOf = (m: RecordMatch) => {
  const t = m.games.map((g) => g.battleTime).filter(Boolean).sort()[0];
  return t ?? `${m.date}T${m.createdAt.slice(11)}`;
};
const timeLabel = (m: RecordMatch) => {
  const t = m.games.map((g) => g.battleTime).filter(Boolean).sort()[0];
  return t ? new Date(t).toLocaleString("ja-JP", { timeZone: "Asia/Tokyo", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" }) : m.date;
};

const today = () => new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10); // 日本時間の日付

export function MatchesTab({ db, refresh }: { db: RecordsState; refresh: () => void }) {
  const [sel, setSel] = useState<string | null>(null);
  const [open, setOpen] = useState<Record<string, boolean>>({});
  // 両方の選手から取り込んで二重になったマッチは一覧に出さない（後から作られた方を重複とみなす）
  const dupIds = useMemo(() => duplicateMatchIds(db.matches), [db.matches]);
  const sorted = useMemo(
    () => db.matches.filter((m) => !dupIds.has(m.id)).sort((a, b) => (a.status === b.status ? whenOf(b).localeCompare(whenOf(a)) : a.status === "live" ? -1 : 1)),
    [db.matches, dupIds],
  );
  const current = db.matches.find((m) => m.id === sel) ?? sorted.find((m) => m.status === "live") ?? null;
  // 「選手 vs 相手」ごとにまとめる。まとまりは新しい順、中のデュエルは古い順
  const groups = useMemo(() => {
    const map = new Map<string, RecordMatch[]>();
    for (const m of sorted) {
      const k = pairKey(m.ourTag, m.oppTag); // 「A vs B」と「B vs A」は同じまとまり
      map.set(k, [...(map.get(k) ?? []), m]);
    }
    return [...map.entries()].map(([key, ms]) => ({ key, ms: [...ms].sort((a, b) => whenOf(a).localeCompare(whenOf(b))) }));
  }, [sorted]);
  const curKey = current ? pairKey(current.ourTag, current.oppTag) : null;
  const removeDups = async () => {
    if (!confirm(`重複して取り込まれたデュエル${dupIds.size}件を削除しますか？（もう一方の記録は残ります）`)) return;
    for (const id of dupIds) await act({ action: "deleteMatch", id });
    refresh();
  };

  return (
    <div className="layout">
      <aside className="panel stack" style={{ gap: 12 }}>
        <NewMatch db={db} onCreated={(id) => { setSel(id); refresh(); }} />
        <div>
          <h2>マッチ一覧</h2>
          {sorted.length === 0 && <p className="muted">まだ記録がありません。</p>}
          {dupIds.size > 0 && (
            <p className="muted" style={{ fontSize: 12 }}>
              2人の両方から取り込んで重複したデュエルが{dupIds.size}件あります（一覧と分析には出していません）。{" "}
              <button className="btn ghost small" onClick={removeDups}>重複を削除</button>
            </p>
          )}
          {groups.map(({ key, ms }) => {
            const first = ms[0]; // まとまりの見出しは一番古いデュエルの向きで出す
            const flip = (m: RecordMatch) => m.ourTag !== first.ourTag;
            const isOpen = open[key] ?? key === curKey;
            let w = 0;
            let l = 0;
            for (const m of ms) {
              const s = matchScore(m);
              const need = Math.ceil(m.format / 2);
              const [mw, ml] = flip(m) ? [s.losses, s.wins] : [s.wins, s.losses];
              if (mw >= need) w++;
              else if (ml >= need) l++;
            }
            return (
              <div key={key} style={{ marginTop: 8 }}>
                <div className="row" style={{ justifyContent: "space-between", flexWrap: "nowrap", cursor: "pointer", padding: "6px 8px", borderRadius: 6, background: "#1a2236" }} onClick={() => setOpen({ ...open, [key]: !isOpen })}>
                  <span>
                    {isOpen ? "▾" : "▸"} <b>{playerLabel(db, first.ourTag)} vs {playerLabel(db, first.oppTag)}</b>
                    <br />
                    <span className="muted" style={{ fontSize: 11 }}>デュエル{ms.length}回 ・最後 {ms[ms.length - 1].date}</span>
                  </span>
                  <span className="row" style={{ gap: 4 }}>
                    {ms.some((m) => m.status === "live") && <span className="cur">試合中</span>}
                    <b style={{ whiteSpace: "nowrap" }}>{w}勝{l}敗</b>
                  </span>
                </div>
                {isOpen && (
                  <ul className="plist" style={{ marginTop: 4, paddingLeft: 12 }}>
                    {ms.map((m, i) => {
                      const s = matchScore(m);
                      return (
                        <li key={m.id} className={current?.id === m.id ? "active" : ""} onClick={() => setSel(m.id)}>
                          <span>
                            デュエル{i + 1}
                            <br />
                            <span className="muted" style={{ fontSize: 11 }}>
                              {timeLabel(m)} ・{KIND_LABEL[m.kind]}{m.event ? ` ・${m.event}` : ""} ・BO{m.format}
                            </span>
                          </span>
                          <span className="row" style={{ gap: 4 }}>
                            {m.status === "live" && <span className="cur">試合中</span>}
                            <b>{flip(m) ? `${s.losses}-${s.wins}` : `${s.wins}-${s.losses}`}</b>
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            );
          })}
        </div>
      </aside>
      <main className="stack">{current ? <MatchDetail key={current.id} db={db} m={current} refresh={refresh} onKeep={() => setSel(current.id)} /> : <p className="muted">左の「新しいマッチ」から始めてください。</p>}</main>
    </div>
  );
}

function NewMatch({ db, onCreated }: { db: RecordsState; onCreated: (id: string) => void }) {
  const own = db.players.filter((p) => p.side !== "opponent");
  const [ourTag, setOur] = useState("");
  const [oppTag, setOpp] = useState("");
  const [kind, setKind] = useState<MatchKind>("practice");
  const [format, setFormat] = useState<3 | 5>(3);
  const [event, setEvent] = useState("");
  const [round, setRound] = useState("");
  const [date, setDate] = useState(today());
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (!ourTag && own[0]) setOur(own[0].tag);
  }, [own, ourTag]);
  const create = async () => {
    setErr(null);
    try {
      const r = await act({ action: "createMatch", ourTag, oppTag, kind, format, event, round, date });
      onCreated(r.created);
    } catch (e) {
      setErr((e as Error).message);
    }
  };
  return (
    <div className="stack" style={{ gap: 6 }}>
      <h2>新しいマッチ</h2>
      <label className="muted">記録する選手</label>
      <select value={ourTag} onChange={(e) => setOur(e.target.value)}>
        <option value="">選ぶ</option>
        {db.players.map((p) => <option key={p.tag} value={p.tag}>{p.name ?? p.tag}</option>)}
      </select>
      <label className="muted">対戦相手</label>
      <select value={oppTag} onChange={(e) => setOpp(e.target.value)}>
        <option value="">選ぶ</option>
        {db.players.filter((p) => p.tag !== ourTag).map((p) => <option key={p.tag} value={p.tag}>{p.name ?? p.tag}{p.team ? `（${p.team}）` : ""}</option>)}
      </select>
      <div className="chips">
        <button className={`chip ${kind === "practice" ? "on" : ""}`} onClick={() => setKind("practice")}>練習</button>
        <button className={`chip ${kind === "tournament" ? "on" : ""}`} onClick={() => setKind("tournament")}>大会</button>
        <span style={{ width: 8 }} />
        <button className={`chip ${format === 3 ? "on" : ""}`} onClick={() => setFormat(3)}>BO3</button>
        <button className={`chip ${format === 5 ? "on" : ""}`} onClick={() => setFormat(5)}>BO5</button>
      </div>
      {kind === "tournament" && (
        <div className="row" style={{ gap: 6 }}>
          <input placeholder="大会名" value={event} onChange={(e) => setEvent(e.target.value)} style={{ flex: 2, minWidth: 0 }} />
          <input placeholder="ラウンド" value={round} onChange={(e) => setRound(e.target.value)} style={{ flex: 1, minWidth: 0 }} />
        </div>
      )}
      <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
      <button className="btn" onClick={create} disabled={!ourTag || !oppTag}>マッチを始める</button>
      {db.players.length < 2 && <p className="muted" style={{ margin: 0 }}>先に「選手」タブで両方の選手を登録してください。</p>}
      {err && <span className="err">{err}</span>}
    </div>
  );
}

function MatchDetail({ db, m, refresh, onKeep }: { db: RecordsState; m: RecordMatch; refresh: () => void; onKeep: () => void }) {
  const s = matchScore(m);
  const [editN, setEditN] = useState<number | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const nextN = m.games.length + 1;
  const canAdd = nextN <= m.format && m.status === "live";
  const editing = editN ?? (canAdd ? nextN : null);

  // 同じ2人のマッチを、マッチ一覧と同じく古い順に「デュエル1, 2…」と番号を振る。リマッチなどで試合を移すとき用
  // 番号は一覧と同じ（重複を除き、向きに関係なく同じ2人のマッチを古い順）。移せるのは同じ向きのマッチだけ
  const dupIds = duplicateMatchIds(db.matches);
  const pair = db.matches
    .filter((x) => !dupIds.has(x.id) && pairKey(x.ourTag, x.oppTag) === pairKey(m.ourTag, m.oppTag))
    .sort((a, b) => whenOf(a).localeCompare(whenOf(b)));
  const moveTargets = pair.map((x, i) => ({ ...x, no: i + 1 })).filter((x) => x.id !== m.id && x.ourTag === m.ourTag);
  const run = async (body: Record<string, unknown>) => {
    setMsg(null);
    try {
      await act(body);
    } catch (e) {
      setMsg((e as Error).message);
    }
    refresh();
  };

  const fetchGame = async (n: number) => {
    setMsg("APIから探しています…");
    try {
      const res = await fetch("/api/records/fetch-game", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ matchId: m.id, n }) });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error);
      setMsg(`第${n}試合をAPIで補完しました`);
      refresh();
    } catch (e) {
      setMsg((e as Error).message);
    }
  };

  return (
    <>
      <section className="panel">
        <div className="row" style={{ justifyContent: "space-between" }}>
          <h2 style={{ margin: 0 }}>
            {playerLabel(db, m.ourTag)} vs {playerLabel(db, m.oppTag)}　<span className={s.wins > s.losses ? "res-win" : s.wins < s.losses ? "res-loss" : ""}>{s.wins}-{s.losses}</span>
          </h2>
          <span className="row" style={{ gap: 6 }}>
            <a className="btn ghost small" style={{ textDecoration: "none" }} href={`/draft?match=${m.id}`}>ドラフト補助を見る</a>
            <span className="muted">{m.date} ・{KIND_LABEL[m.kind]}{m.event ? ` ・${m.event}` : ""}{m.round ? ` ${m.round}` : ""} ・BO{m.format}</span>
            {m.status === "live" ? (
              <button className="btn ghost small" onClick={() => { onKeep(); act({ action: "updateMatch", id: m.id, status: "done" }).then(refresh); }}>マッチを終える</button>
            ) : (
              <button className="btn ghost small" onClick={() => act({ action: "updateMatch", id: m.id, status: "live" }).then(refresh)}>試合中に戻す</button>
            )}
            <button className="btn ghost small" onClick={() => confirm("このマッチを削除しますか？") && act({ action: "deleteMatch", id: m.id }).then(refresh)}>削除</button>
          </span>
        </div>
        {m.games.length === 0 && <p className="muted">まだ試合がありません。</p>}
        {m.games.map((g) => (
          <div key={g.n} className="game" style={{ gridTemplateColumns: "96px 1fr auto" }}>
            <div>
              <b>第{g.n}試合</b>
              <br />
              {g.result ? (
                <span className={g.result === "win" ? "res-win" : "res-loss"}>{g.result === "win" ? "勝ち" : "負け"}</span>
              ) : (
                <ResultButtons onPick={(result) => run({ action: "setGame", matchId: m.id, n: g.n, game: { result } })} />
              )}
              {g.ourCrowns !== undefined && <span className="muted"> {g.ourCrowns}-{g.oppCrowns}</span>}
            </div>
            <div className="stack" style={{ gap: 4 }}>
              <div className="row" style={{ gap: 6 }}><span className="muted" style={{ width: 36 }}>自分</span><Deck cards={g.ourDeck} size={34} /></div>
              <div className="row" style={{ gap: 6 }}><span className="muted" style={{ width: 36 }}>相手</span><Deck cards={g.oppDeck} size={34} /></div>
              {(g.hardCards?.length || g.keyCards?.length || g.memo) && (
                <span className="muted" style={{ fontSize: 12 }}>
                  {g.hardCards?.length ? `きつかった: ${g.hardCards.map(nameOf).join("、")}　` : ""}
                  {g.keyCards?.length ? `刺さった: ${g.keyCards.map(nameOf).join("、")}　` : ""}
                  {g.memo ?? ""}
                </span>
              )}
            </div>
            <div className="stack" style={{ gap: 4 }}>
              <button className="btn ghost small" onClick={() => setEditN(g.n)}>直す</button>
              <button className="btn ghost small" onClick={() => fetchGame(g.n)} title="試合後、公式APIのバトルログからデッキとクラウンを入れる">APIで補完</button>
              <span className="row" style={{ gap: 4 }}>
                <button className="btn ghost small" title="1つ前と入れ替える" disabled={g.n === 1} onClick={() => run({ action: "moveGame", matchId: m.id, n: g.n, dir: -1 })}>↑</button>
                <button className="btn ghost small" title="1つ後ろと入れ替える" disabled={g.n === m.games.length} onClick={() => run({ action: "moveGame", matchId: m.id, n: g.n, dir: 1 })}>↓</button>
              </span>
              {moveTargets.length > 0 && (
                <select
                  value=""
                  title="別のマッチ（デュエル）へ移す"
                  onChange={(e) => e.target.value && run({ action: "moveGameTo", matchId: m.id, n: g.n, toMatchId: e.target.value })}
                  style={{ fontSize: 12, maxWidth: 120 }}
                >
                  <option value="">別のマッチへ移す</option>
                  {moveTargets.map((t) => (
                    <option key={t.id} value={t.id} disabled={t.games.length >= t.format}>
                      デュエル{t.no}（{timeLabel(t)} {matchScore(t).wins}-{matchScore(t).losses}{t.games.length >= t.format ? " 満杯" : ""}）
                    </option>
                  ))}
                </select>
              )}
              <button className="btn ghost small" onClick={() => confirm(`第${g.n}試合を削除しますか？`) && act({ action: "deleteGame", matchId: m.id, n: g.n }).then(refresh)}>削除</button>
            </div>
          </div>
        ))}
        {msg && <p className="muted">{msg}</p>}
        {!canAdd && editN === null && m.status === "live" && <p className="muted">BO{m.format}の試合数に達しました。</p>}
      </section>
      {editing !== null && (
        <GameEditor
          key={`${m.id}-${editing}`}
          db={db}
          m={m}
          n={editing}
          onDone={(complete) => {
            // デッキが途中までの一時保存なら、同じ試合の入力を続けられるようにする
            setEditN(complete ? null : editing);
            setMsg(complete ? null : `第${editing}試合を一時保存しました。残りのカードが分かったら続けて入れられます`);
            refresh();
          }}
          onCancel={editN !== null ? () => { setEditN(null); setMsg(null); } : undefined}
          cancelLabel={canAdd && nextN !== editing ? `第${nextN}試合の入力へ` : "やめる"}
        />
      )}
    </>
  );
}

const nameOf = (k: string) => cardName(k);

function GameEditor({ db, m, n, onDone, onCancel, cancelLabel }: { db: RecordsState; m: RecordMatch; n: number; onDone: (complete: boolean) => void; onCancel?: () => void; cancelLabel: string }) {
  const prev: RecordGame | undefined = m.games.find((g) => g.n === n);
  const [side, setSide] = useState<"opp" | "our">("opp");
  const [oppDeck, setOppDeck] = useState<string[]>(prev?.oppDeck ?? []);
  const [ourDeck, setOurDeck] = useState<string[]>(prev?.ourDeck ?? []);
  // この画面で勝敗を触るまでは、保存済みの勝敗（一覧やドラフト補助から入れたもの）をそのまま使う
  const [picked, setResult] = useState<RecordGame["result"] | undefined>(undefined);
  const result = picked === undefined ? prev?.result ?? null : picked;
  const complete = oppDeck.length === 8 && ourDeck.length === 8;
  const [hard, setHard] = useState<string[]>(prev?.hardCards ?? []);
  const [key, setKey] = useState<string[]>(prev?.keyCards ?? []);
  const [memo, setMemo] = useState(prev?.memo ?? "");
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  // 同じマッチの他の試合で使ったカード（重複禁止ルール）
  const others = m.games.filter((g) => g.n !== n);
  const usedOpp = new Set(others.flatMap((g) => g.oppDeck.map(baseKey)));
  const usedOur = new Set(others.flatMap((g) => g.ourDeck.map(baseKey)));

  const save = async (toDraft = false) => {
    setSaving(true);
    setErr(null);
    try {
      await act({ action: "setGame", matchId: m.id, n, game: { oppDeck, ourDeck, ...(picked !== undefined && { result: picked }), hardCards: hard, keyCards: key, memo } });
      if (toDraft) window.location.href = `/draft?match=${m.id}`;
      else onDone(complete || result !== null);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="panel m-like stack" style={{ gap: 10 }}>
      <div className="row" style={{ justifyContent: "space-between" }}>
        <h2 style={{ margin: 0 }}>第{n}試合{prev ? "を直す" : "を入力"}</h2>
        {onCancel && <button className="btn ghost small" onClick={onCancel}>{cancelLabel}</button>}
      </div>
      <div className="chips">
        <button className={`chip ${side === "opp" ? "on" : ""}`} onClick={() => setSide("opp")}>相手のデッキ {oppDeck.length}/8</button>
        <button className={`chip ${side === "our" ? "on" : ""}`} onClick={() => setSide("our")}>自分のデッキ {ourDeck.length}/8</button>
      </div>
      {side === "opp" ? (
        <DeckPicker value={oppDeck} onChange={setOppDeck} used={usedOpp} />
      ) : (
        <DeckPicker value={ourDeck} onChange={setOurDeck} used={usedOur} />
      )}
      <div className="row">
        <button className={`btn win big ${result === "win" ? "selected" : ""}`} onClick={() => setResult(result === "win" ? null : "win")}>{playerLabel(db, m.ourTag)} 勝ち</button>
        <button className={`btn loss big ${result === "loss" ? "selected" : ""}`} onClick={() => setResult(result === "loss" ? null : "loss")}>{playerLabel(db, m.ourTag)} 負け</button>
      </div>
      <div>
        <h3>きつかった相手のカード</h3>
        <CardChooser from={oppDeck} value={hard} onChange={setHard} />
        <h3>刺さった自分のカード</h3>
        <CardChooser from={ourDeck} value={key} onChange={setKey} />
        <h3>メモ</h3>
        <input style={{ width: "100%" }} placeholder="一言（任意）" value={memo} onChange={(e) => setMemo(e.target.value)} />
      </div>
      <div className="row">
        <button className="btn big" disabled={saving || (oppDeck.length === 0 && ourDeck.length === 0)} onClick={() => save()}>{saving ? "保存中…" : result ? "保存" : "一時保存（勝敗はあとで）"}</button>
        <button className="btn ghost big" disabled={saving || (oppDeck.length === 0 && ourDeck.length === 0)} onClick={() => save(true)}>保存してドラフト補助へ</button>
      </div>
      <p className="muted" style={{ margin: 0 }}>デッキは分かったところまでで一時保存できます。勝敗は、上の試合一覧かドラフト補助の「勝ち」「負け」を押すだけで後から入ります。</p>
      {err && <span className="err">{err}</span>}
    </section>
  );
}
