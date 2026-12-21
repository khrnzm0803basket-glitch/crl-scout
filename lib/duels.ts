// 練習の取り込みで、同じ相手との続けての試合をデュエルに区切る
type B = { excluded: boolean; duelStart: boolean };

/**
 * 古い順の試合を size 試合ずつデュエルに区切る。
 * 外した試合（excluded）は数えずに今のデュエルに並べる。duelStart の試合からは新しいデュエルにする。
 */
export function splitDuels<T extends B>(battles: T[], size: number): T[][] {
  const out: T[][] = [];
  let cur: T[] | null = null;
  let counted = 0;
  for (const b of battles) {
    if (!cur || (!b.excluded && (counted >= size || (b.duelStart && counted > 0)))) {
      cur = [];
      counted = 0;
      out.push(cur);
    }
    cur.push(b);
    if (!b.excluded) counted++;
  }
  return out;
}
