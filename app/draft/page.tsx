import { DraftView } from "@/components/DraftView";

export default function DraftPage() {
  return (
    <>
      <div className="top">
        <h1>ドラフト補助</h1>
        <span style={{ flex: 1 }} />
        <a href="/records">記録の入力</a>
        <a href="/">相手情報</a>
      </div>
      <DraftView />
    </>
  );
}
