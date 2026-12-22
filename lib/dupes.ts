// 同じ対戦が2回記録されたかを見分ける。対戦した2人の両方から取り込むと、同じ試合が
// 「A vs B」「B vs A」の2つのマッチに入るため、2人の組と対戦時刻で照合する。
// 2人のバトルログで時刻が少しずれても同じ試合とみなすよう、2分までの差は許す（推測の幅）。

const WINDOW_MS = 2 * 60_000;

export const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

export type BattleIndex = {
  add: (a: string, b: string, t: string) => void;
  has: (a: string, b: string, t: string) => boolean;
};

export function battleIndex(): BattleIndex {
  const map = new Map<string, number[]>();
  return {
    add(a, b, t) {
      const ms = Date.parse(t);
      if (Number.isNaN(ms)) return;
      const k = pairKey(a, b);
      map.set(k, [...(map.get(k) ?? []), ms]);
    },
    has(a, b, t) {
      const ms = Date.parse(t);
      if (Number.isNaN(ms)) return false;
      return (map.get(pairKey(a, b)) ?? []).some((x) => Math.abs(x - ms) <= WINDOW_MS);
    },
  };
}

type M = { id: string; ourTag: string; oppTag: string; createdAt?: string; games: { battleTime?: string }[] };

/** 全試合が、先に作られた別のマッチの試合と同じ対戦になっているマッチ（＝重複）の id */
export function duplicateMatchIds(matches: M[]): Set<string> {
  const idx = battleIndex();
  const dup = new Set<string>();
  for (const m of [...matches].sort((a, b) => (a.createdAt ?? "").localeCompare(b.createdAt ?? ""))) {
    const times = m.games.map((g) => g.battleTime);
    if (times.length > 0 && times.every((t) => t && idx.has(m.ourTag, m.oppTag, t))) {
      dup.add(m.id);
      continue;
    }
    for (const t of times) if (t) idx.add(m.ourTag, m.oppTag, t);
  }
  return dup;
}
