import { short } from "@/lib/format";

export default function TxLink({ hash, link, explorer }: { hash: string; link?: string | null; explorer?: string }) {
  const href = link ?? (explorer ? `${explorer}/tx/${hash}` : undefined);
  if (!href) return <span className="mono">{short(hash, 6)}</span>;
  return (
    <a href={href} target="_blank" rel="noreferrer" className="mono" title={hash}>
      {short(hash, 6)} ↗
    </a>
  );
}
