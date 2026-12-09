// 동백이: Pier's guide, a camellia (Busan's city flower; also our team name).
// Only where something is explained, never next to money figures.
type Pose = "base" | "guide" | "look" | "no";
const alt: Record<Pose, string> = { base: "동백이", guide: "안내하는 동백이", look: "살펴보는 동백이", no: "안 된다고 알려 주는 동백이" };

export function Mascot({ pose = "base", size = 72, className = "" }: { pose?: Pose; size?: number; className?: string }) {
  return <img className={`mascot ${className}`} src={`mascot/${pose}.png`} alt={alt[pose]} height={size} width={Math.round(size * 0.74)} />;
}

export function EmptyNote({ text }: { text: string }) {
  return (
    <div className="empty-note">
      <Mascot pose="look" size={64} />
      <p>{text}</p>
    </div>
  );
}
