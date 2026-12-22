"use client";
// ドラフト補助：保存した練習・大会の記録から採用率を出し、マッチ内の残りカードで組めるデッキを並べる
import { useCallback, useEffect, useMemo, useState } from "react";
import { CardImg, Deck } from "./CardImg";
import { pct } from "./client";
import {
  conflicts,
  defaultMatch,
  findCombos,
  playerUsage,
  poolDecks,
  recordedRows,
  usedInMatch,
  type ApiDeckRow,
  type DraftMatch,
  type KindFilter,
  type PoolDeck,
  type SourceFilter,
  type Usage,
} from "@/lib/draft";
import { cardName, sortByRarity } from "@/lib/cards";
import { gamesAfterCurrent, pastGames } from "@/lib/draftAdvice";
import { isDecided } from "@/lib/records";
import { act } from "./records/useRecords";
import { ResultButtons } from "./records/ResultButtons";
import { DraftAdvice } from "./DraftAdvice";

type RecordPlayer = { tag: string; name?: string; team?: string; side?: "own" | "pro" | "opponent" };
type Records = { players: RecordPlayer[]; matches: DraftMatch[] };

const KIND_LABEL: Record<KindFilter, string> = { all: "練習と大会", practice: "練習だけ", tournament: "大会だけ" };
const SOURCE_LABEL: Record<SourceFilter, string> = { records: "記録だけ", both: "記録＋API", api: "APIだけ" };

/** 公式APIのバトルログ（直近25戦ほど）から、その選手が使ったデッキを取る */
function useApiDecks(tag: string | undefined, enabled: boolean) {
  const [rows, setRows] = useState<ApiDeckRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const load = useCallback(
    async (fresh = false) => {
      if (!tag || !enabled) return;
      setLoading(true);
      try {
        const res = await fetch(`/api/draft/battlelog?tag=${encodeURIComponent(tag)}${fresh ? "&fresh=1" : ""}`, { cache: "no-store" });
        const j = await res.json();
        if (!res.ok) throw new Error(j.error ?? "バトルログの取得に失敗しました");
        setRows(j.rows);
        setError(null);
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setLoading(false);
      }
    },
    [tag, enabled],
  );
  useEffect(() => {
    setRows([]);
    load();
  }, [load]);
  return { rows, error, loading, reload: () => load(true) };
}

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
  return { data, error, reload: load };
}

/** 指定したプロ選手それぞれのバトルログを取る */
function useProDecks(tags: string[]) {
  const [rowsByTag, setRowsByTag] = useState<Record<string, ApiDeckRow[]>>({});
  const [errors, setErrors] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const key = tags.join(",");
  const load = useCallback(
    async (fresh = false) => {
      const list = key ? key.split(",") : [];
      if (list.length === 0) return setRowsByTag({});
      setLoading(true);
      const out: Record<string, ApiDeckRow[]> = {};
      const errs: string[] = [];
      await Promise.all(
        list.map(async (t) => {
          try {
            const res = await fetch(`/api/draft/battlelog?tag=${encodeURIComponent(t)}${fresh ? "&fresh=1" : ""}`, { cache: "no-store" });
            const j = await res.json();
            if (!res.ok) throw new Error(j.error ?? "取得に失敗");
            out[t] = j.rows;
          } catch (e) {
            errs.push(`#${t}：${(e as Error).message}`);
          }
        }),
      );
      setRowsByTag(out);
      setErrors(errs);
      setLoading(false);
    },
    [key],
  );
  useEffect(() => {
    load();
  }, [load]);
  return { rowsByTag, errors, loading, reload: () => load(true) };
}

export function DraftView() {
  const { data, error, reload } = useRecords();
  const [matchId, setMatchId] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  // 記録の入力画面から来たときは、そのマッチを開く（/draft?match=…）
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("match");
    if (id) setMatchId(id);
  }, []);
  const [kind, setKind] = useState<KindFilter>("all");
  const [source, setSource] = useState<SourceFilter>("both");

  const matches = useMemo(
    () => [...(data?.matches ?? [])].sort((a, b) => (b.updatedAt ?? b.date).localeCompare(a.updatedAt ?? a.date)),
    [data],
  );
  const match = matches.find((m) => m.id === matchId) ?? defaultMatch(matches);
  const useApi = source !== "records";
  const ourApi = useApiDecks(match?.ourTag, useApi);
  const oppApi = useApiDecks(match?.oppTag, useApi);
  const pros = (data?.players ?? []).filter((p) => p.side === "pro");
  const [proOff, setProOff] = useState<Set<string>>(new Set());
  const proTags = pros.map((p) => p.tag).filter((t) => !proOff.has(t));
  const proApi = useProDecks(proTags);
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
  // 候補が足りないときに使う、ほかの選手（今の相手も含む）のデッキ
  const others = (tag: string, rivalTag: string, rivalApi: ApiDeckRow[]) => {
    const rows = recordedRows(data.matches, tag);
    return poolDecks({ ...rows, [rivalTag]: [...(rows[rivalTag] ?? []), ...rivalApi] });
  };
  const next = gamesAfterCurrent(match);
  const decided = isDecided(match);
  const setResult = async (n: number, result: "win" | "loss") => {
    try {
      await act({ action: "setGame", matchId: match.id, n, game: { result } });
      setSaveError(null);
    } catch (e) {
      setSaveError((e as Error).message);
    }
    reload();
  };
  const ourUsage = playerUsage(data.matches, match.ourTag, kind, undefined, ourApi.rows, source);
  const oppUsage = playerUsage(data.matches, match.oppTag, kind, undefined, oppApi.rows, source);
  const pool = poolDecks(proApi.rowsByTag);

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
            <span className="muted">{decided ? "決着済み" : `残り最大${next.after}試合`}</span>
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
        <div className="chips" style={{ marginTop: 8 }}>
          <span className="muted">デッキの出どころ：</span>
          {(Object.keys(SOURCE_LABEL) as SourceFilter[]).map((s) => (
            <button key={s} className={`chip ${source === s ? "on" : ""}`} onClick={() => setSource(s)}>
              {SOURCE_LABEL[s]}
            </button>
          ))}
          {useApi && (
            <button
              className="chip"
              disabled={ourApi.loading || oppApi.loading}
              onClick={() => {
                ourApi.reload();
                oppApi.reload();
              }}
            >
              {ourApi.loading || oppApi.loading ? "取得中…" : "APIを再取得"}
            </button>
          )}
          {useApi && <span className="muted">API＝公式のバトルログ（直近25戦ほど、ランク・フレバトなど）。採用率の集計の切り替えは記録にだけ効きます</span>}
        </div>
        {match.games.map((g, i) => (
          <div key={i} className="draft-game">
            <b>第{i + 1}試合</b>
            {g.result ? (
              <span className={g.result === "win" ? "res-win" : "res-loss"}>{g.result === "win" ? "勝ち" : "負け"}</span>
            ) : (
              <ResultButtons onPick={(r) => setResult(i + 1, r)} />
            )}
            <Deck cards={g.ourDeck ?? []} size={36} />
            <span className="muted">vs</span>
            <Deck cards={g.oppDeck ?? []} size={36} />
          </div>
        ))}
        {saveError && <p className="err" style={{ margin: 0 }}>{saveError}</p>}
      </div>

      <DraftAdvice
        our={{ tag: match.ourTag, usage: ourUsage, used: used.our, past: pastGames(data.matches, match.ourTag), others: others(match.ourTag, match.oppTag, oppApi.rows) }}
        opp={{ tag: match.oppTag, usage: oppUsage, used: used.opp, past: pastGames(data.matches, match.oppTag), others: others(match.oppTag, match.ourTag, ourApi.rows) }}
        pool={pool}
        gamesAfter={next.after}
        nextNo={next.nextNo}
        current={next.current}
        decided={decided}
        name={name}
      />

      <div className="draft-cols">
        <SideView
          title={`自分：${name(match.ourTag)}`}
          usage={ourUsage}
          used={used.our}
          left={next.after}
          apiError={useApi ? ourApi.error : null}
        />
        <SideView
          title={`相手：${name(match.oppTag)}`}
          usage={oppUsage}
          used={used.opp}
          left={next.after}
          apiError={useApi ? oppApi.error : null}
        />
      </div>

      <div className="panel">
        <div className="row" style={{ justifyContent: "space-between" }}>
          <h2 style={{ margin: 0 }}>プロ選手のバトル履歴から</h2>
          {pros.length > 0 && (
            <button className="chip" disabled={proApi.loading} onClick={proApi.reload}>
              {proApi.loading ? "取得中…" : "再取得"}
            </button>
          )}
        </div>
        {pros.length === 0 ? (
          <p className="muted">
            参考にするプロ選手がいません。<a href="/records">記録の入力</a>の選手タブで、区分を「プロ選手」にして追加すると、その人たちの直近の対戦デッキがここに出ます。
          </p>
        ) : (
          <>
            <div className="chips" style={{ marginTop: 8 }}>
              <span className="muted">対象（押すと外す・戻す）：</span>
              {pros.map((p) => (
                <button
                  key={p.tag}
                  className={`chip ${proOff.has(p.tag) ? "" : "on"}`}
                  onClick={() =>
                    setProOff((s) => {
                      const n = new Set(s);
                      if (n.has(p.tag)) n.delete(p.tag);
                      else n.add(p.tag);
                      return n;
                    })
                  }
                >
                  {p.name ?? `#${p.tag}`}
                </button>
              ))}
            </div>
            {proApi.errors.map((e) => (
              <p key={e} className="err" style={{ margin: 0 }}>{e}</p>
            ))}
            <div className="draft-cols">
              <PoolView title="自分がまだ組めるデッキ" decks={pool} used={used.our} name={name} />
              <PoolView title="相手がまだ組めるデッキ" decks={pool} used={used.opp} name={name} />
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function times(d: { count: number; apiCount: number }): string {
  if (d.apiCount === 0) return `${d.count}回`;
  if (d.apiCount === d.count) return `API ${d.count}回`;
  return `${d.count}回（うちAPI ${d.apiCount}）`;
}

function SideView({ title, usage, used, left, apiError }: { title: string; usage: Usage; used: Set<string>; left: number; apiError: string | null }) {
  const ready = usage.decks.filter((d) => conflicts(d.deck, used).length === 0);
  const swap = usage.decks
    .map((d) => ({ d, c: conflicts(d.deck, used) }))
    .filter(({ c }) => c.length > 0 && c.length <= 2);
  const combos = left > 1 ? findCombos(usage.decks, used, left, 3) : [];

  return (
    <div className="panel">
      <h2>{title}</h2>
      <p className="muted" style={{ margin: 0 }}>
        {usage.total}戦{usage.apiTotal > 0 ? `（記録 ${usage.total - usage.apiTotal}・API ${usage.apiTotal}）` : ""} ・ 勝率{" "}
        {pct(usage.decided ? usage.wins / usage.decided : null)}
      </p>
      {apiError && <p className="err" style={{ margin: 0 }}>APIのデッキを取れませんでした：{apiError}</p>}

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
          <Deck cards={d.deck} size={38} />
          <span className="muted">{times(d)} ・ 勝率 {pct(d.decided ? d.wins / d.decided : null)}</span>
        </div>
      ))}
      {ready.length === 0 && <p className="muted">そのまま組めるデッキはありません</p>}

      {swap.length > 0 && (
        <>
          <h3>1〜2枚の入れ替えで組めるデッキ</h3>
          {swap.slice(0, 4).map(({ d, c }) => (
            <div key={d.id} className="draft-deck">
              <Deck cards={d.deck} size={38} />
              <span className="muted">
                {times(d)} ・ 使用済み：<span className="res-loss">{c.map(cardName).join("、")}</span>
              </span>
            </div>
          ))}
        </>
      )}

      {left > 1 && (
        <>
          <h3>この後の{left}試合分、カードが被らない組み合わせ</h3>
          {combos.map((co, i) => (
            <div key={i} className="draft-combo">
              {co.decks.map((d) => (
                <div key={d.id} className="draft-deck">
                  <Deck cards={d.deck} size={32} />
                  <span className="muted">{times(d)}</span>
                </div>
              ))}
            </div>
          ))}
          {combos.length === 0 && <p className="muted">今あるデッキだけでは組み合わせが見つかりません</p>}
        </>
      )}
    </div>
  );
}

function PoolView({ title, decks, used, name }: { title: string; decks: PoolDeck[]; used: Set<string>; name: (tag: string) => string }) {
  const ready = decks.filter((d) => conflicts(d.deck, used).length === 0);
  return (
    <div>
      <h3>{title}（使った人数・回数の多い順）</h3>
      {ready.slice(0, 8).map((d) => (
        <div key={d.id} className="draft-deck">
          <Deck cards={d.deck} size={38} />
          <span className="muted">
            {d.players.map(name).join("・")} ・ {d.count}回 ・ 勝率 {pct(d.decided ? d.wins / d.decided : null)}
          </span>
        </div>
      ))}
      {ready.length === 0 && <p className="muted">{decks.length === 0 ? "デッキを取得できていません" : "そのまま組めるデッキはありません"}</p>}
    </div>
  );
}
