// カードの相性知識（Nozo に教えてもらった内容）。ドラフト補助のおすすめの注意点に使う。
// 新しい呪文を足すときは SPELL_WEAK に「呪文のkey: [弱いユニットのkey, ...]」を1行追加する。
// key の後ろに ":normal" を付けると、通常版だけ（進化・ヒーロー版は弱くない）という意味。
import { baseKey, variantOf } from "./cards";

/** 呪文 → その呪文に弱いユニット */
export const SPELL_WEAK: Record<string, string[]> = {
  // 2026-12-21 Nozo: アチャクイ、ネクロ、エンプ、ライドラ、進化以外のウィザード、フェニ、三銃士
  lightning: ["archer-queen", "witch", "spirit-empress", "electro-dragon", "wizard:normal", "phoenix", "three-musketeers"],
  // 2026-12-21 Nozo: ザッピー、マザネク、スケドラ、マジアチャ、ホバ、ロイホグ、アイウィズ、ガゴ群れ
  fireball: ["zappies", "mother-witch", "skeleton-dragons", "magic-archer", "flying-machine", "royal-hogs", "ice-wizard", "minion-horde"],
  // 2026-12-21 Nozo: 矢の雨・ヴァインに弱い = 吹き矢、プリンセス、ロケ砲、ガゴ、ガゴ群れ、ボンバー、アーチャー
  arrows: ["dart-goblin", "princess", "firecracker", "minions", "minion-horde", "bomber", "archers"],
  vines: ["dart-goblin", "princess", "firecracker", "minions", "minion-horde", "bomber", "archers"],
  // 2026-12-21 Nozo: ザップ・レイジに弱い = スケ部、コウモリ、ギャング、槍ゴブ
  zap: ["skeleton-army", "bats", "goblin-gang", "spear-goblins"],
  rage: ["skeleton-army", "bats", "goblin-gang", "spear-goblins"],
  // 2026-12-21 Nozo: ヴォイドは単体ユニット全般に強いが、複数体のカードや建物の突破には向かない。現環境ではアチャクイ対策。
  // 注意が多くなりすぎないよう、今はアーチャークイーンだけ（新カードのため key は公式API名から作る "void"）
  void: ["archer-queen"],
  // ポイズンは弱いカードを決めにくいので入れない（Nozo）
};

/** デッキの中で、その呪文に弱いカード（デッキでの表記のまま） */
export function weakTo(spell: string, deck: string[]): string[] {
  const list = SPELL_WEAK[baseKey(spell)] ?? [];
  return deck.filter((k) =>
    list.some((w) => {
      const [key, only] = w.split(":");
      return baseKey(k) === key && (only !== "normal" || variantOf(k) === "normal");
    }),
  );
}

/**
 * 主軸 → その主軸に強いメタカード（Nozo に教えてもらった内容）。
 * 新しく足すときは「主軸のkey: [メタカードのkey, ...]」を1行追加する。
 */
export const WIN_CON_COUNTERS: Record<string, string[]> = {
  // 2026-12-21 Nozo: ジャイ、エレジャイ、ゴブジャイ、ゴレにはペッカやインフェルノタワー、インドラが強い
  giant: ["pekka", "inferno-tower", "inferno-dragon"],
  "electro-giant": ["pekka", "inferno-tower", "inferno-dragon"],
  "goblin-giant": ["pekka", "inferno-tower", "inferno-dragon"],
  golem: ["pekka", "inferno-tower", "inferno-dragon"],
  // 2026-12-21 Nozo: 空の主軸（バルーン、ラヴァ、ガゴジャイ）にはゴブ小屋、テスラ、インフェ、インドラ、コウモリが強い
  balloon: ["goblin-hut", "tesla", "inferno-tower", "inferno-dragon", "bats"],
  "lava-hound": ["goblin-hut", "tesla", "inferno-tower", "inferno-dragon", "bats"],
  // 2026-12-21 Nozo: ラム（ラムライダー）、攻城（攻城バーバリアン=バトルラム）にはノックバックできるカードが強い
  "ram-rider": ["bowler", "electro-wizard", "mega-knight", "the-log", "giant-snowball"],
  "battle-ram": ["bowler", "electro-wizard", "mega-knight", "the-log", "giant-snowball"],
  "minion-giant": ["goblin-hut", "tesla", "inferno-tower", "inferno-dragon", "bats"], // ガーゴイルジャイアント（公式API名 Minion Giant）
};

/** デッキの主軸ごとに、その主軸に強いメタカード */
export function countersFor(deck: string[]): { winCon: string; counters: string[] }[] {
  const out: { winCon: string; counters: string[] }[] = [];
  for (const k of new Set(deck.map(baseKey))) {
    const c = WIN_CON_COUNTERS[k];
    if (c?.length) out.push({ winCon: k, counters: c });
  }
  return out;
}
