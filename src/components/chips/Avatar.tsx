import { useData } from '../../data/store';

export function Avatar({ id, size = 22 }: { id: string; size?: number }) {
  const m = useData(s => s.members.find(x => x.id === id));
  if (!m) return null;
  return <span className="av" style={{ background: m.bg, color: m.fg, width: size, height: size }} title={m.name}>{m.initials}</span>;
}
