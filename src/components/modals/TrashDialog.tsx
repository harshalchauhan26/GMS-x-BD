import { useMemo, useState } from 'react';
import { useData } from '../../data/store';
import { usePerms } from '../../lib/me';
import { useT } from '../../lib/t';
import { Dialog } from './Dialog';

const TAG: Record<string, string> = { deal: 'blue', action: 'green', subaction: 'green', target: 'pink', view: 'gray' };
const when = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

/** Everything deleted or archived, newest first. Anyone can restore; only the owner can delete for good. */
export function TrashDialog({ onClose }: { onClose: () => void }) {
  const t = useT();
  const lines = useData(s => s.lines);
  const views = useData(s => s.views);
  const members = useData(s => s.members);
  const activity = useData(s => s.activity);
  const schema = useData(s => s.schema);
  const { restoreLine, purgeLine, updateView, purgeView } = useData.getState();
  const isOwner = usePerms().purge;
  const [q, setQ] = useState('');

  const items = useMemo(() => {
    const byId = new Map(lines.map(l => [l.id, l]));
    const who = (lineId: string) => members.find(m => m.id === activity.filter(e => e.lineId === lineId && e.kind === 'deleted').slice(-1)[0]?.actorId)?.name ?? '';
    const rows = [
      // top-level only: a child trashed together with its parent is restored with it
      ...lines.filter(l => l.deletedAt && !(l.parentId && byId.get(l.parentId)?.deletedAt === l.deletedAt)).map(l => ({
        id: l.id, kind: l.type as string, chip: schema.entities.find(e => e.key === l.type)?.label ?? l.type, title: l.title || 'Untitled',
        at: l.deletedAt!, archived: !!l.archived, by: who(l.id), restore: () => restoreLine(l.id), purge: () => purgeLine(l.id),
      })),
      ...views.filter(v => v.deletedAt).map(v => ({
        id: v.id, kind: 'view', chip: t('tr.savedView'), title: v.name, at: v.deletedAt!, archived: false, by: '',
        restore: () => updateView(v.id, { deletedAt: null }), purge: () => purgeView(v.id),
      })),
    ];
    return rows.sort((a, b) => b.at.localeCompare(a.at)).filter(r => r.title.toLowerCase().includes(q.toLowerCase()));
  }, [lines, views, members, activity, schema, q, restoreLine, purgeLine, updateView, purgeView, t]);

  return (
    <Dialog caption={t('tr.caption')} title={t('tr.title')} onClose={onClose} width={620}>
      <p className="muted small">{t('tr.sub', { n: String(items.length) })}</p>
      <input className="fe-input" placeholder={t('tr.search')} aria-label={t('tr.search')} value={q} onChange={e => setQ(e.target.value)} />
      <div className="trash-list">
        {items.length === 0 && <p className="muted">{t('tr.empty')}</p>}
        {items.map(r => (
          <div className="trow" key={r.kind + r.id}>
            <span className={'ttag ' + (TAG[r.kind] ?? 'gray')}>{r.chip}</span>
            <div className="tmain"><div className="ttitle">{r.title}</div>
              <div className="muted small">{t(r.archived ? 'tr.archived' : 'tr.deleted', { date: when(r.at), name: r.by || '—' })}</div></div>
            <button className="tbx" onClick={r.restore}>{t('tr.restore')}</button>
            {isOwner && <button className="tbx danger-btn" onClick={r.purge}>{t('tr.purge')}</button>}
          </div>
        ))}
      </div>
    </Dialog>
  );
}
