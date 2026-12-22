"use client";
// 勝敗待ちの試合に、あとから1回押すだけで勝敗を入れるボタン
export function ResultButtons({ onPick }: { onPick: (r: "win" | "loss") => void }) {
  return (
    <span className="stack" style={{ gap: 4 }}>
      <span className="muted" style={{ fontSize: 12 }}>勝敗待ち</span>
      <span className="row" style={{ gap: 4, flexWrap: "nowrap" }}>
        <button className="btn win small" onClick={() => onPick("win")}>勝ち</button>
        <button className="btn loss small" onClick={() => onPick("loss")}>負け</button>
      </span>
    </span>
  );
}
