import { ReactNode, useMemo, useState } from 'react';
import { useWorkspace } from '../../data/workspaces';
import { useData } from '../../data/store';
import type { ActivityEvent, Line } from '../../data/types';
import { useUI } from '../../store/ui';
import { useNotifications } from '../../lib/activity';
import { useMe, useMeId, usePerms } from '../../lib/me';
import * as keys from '../../lib/outline-keys';
import { pathTitles } from '../../lib/pipeline';
import { useT } from '../../lib/t';
import { stageKind } from '../../lib/tree';
import { Avatar } from '../../components/chips/Avatar';
import { FieldValue } from '../../components/chips/FieldChip';
import { StageChip } from '../../components/chips/StageChip';
import { Popover } from '../../components/menus/Popover';
import * as Ic from '../../components/shell/Icons';

type Tab = 'foryou' | 'activity' | 'notifs';
const WEEK = 7 * 864e5;

function useCtx() {
  const lines = useData(s => s.lines);
  const schema = useData(s => s.schema);
  const byId = useMemo(() => new Map(lines.map(l => [l.id, l])), [lines]);
  const entity = (l?: Line) => schema.entities.find(e => e.key === l?.type)?.label ?? '';
  return { lines, schema, byId, entity };
}

// ------------------------------------------------------------------ For you
function QRow({ line }: { line: Line }) {
  const t = useT();
  const ws = useWorkspace();
  const { byId, schema, entity } = useCtx();
  const openDetail = useUI(s => s.openDetail);
  const gf = schema.fields.find(f => f.key === schema.metrics.color);
  let root = line; while (root.parentId && byId.get(root.parentId)) root = byId.get(root.parentId)!;
  const seg = gf?.options?.find(o => o.value === root.fields[gf.key])?.label;
  const path = [...pathTitles(byId, line), seg, ws.name].filter(Boolean).join(' · ');
  const show = schema.fields.filter(f => !f.hidden && f.appliesTo.includes(line.type) && ['date', 'person'].includes(f.type) && f.showOnLine);
  return (
    <div className="qrow">
      <input type="checkbox" className="round" aria-label={t('inbox.tick')} checked={false} onChange={() => keys.toggleDone(line.id)} />
      <span className="typetag">{entity(line)}</span>
      <div className="qmain"><button className="ltitle" onClick={() => openDetail(line.id)}>{line.title || 'Untitled'}</button><div className="lcrumb">{path}</div></div>
      <div className="ol-chips"><StageChip line={line} />{show.map(f => <FieldValue key={f.key} field={f} line={line} />)}</div>
    </div>
  );
}

function QGroup({ icon, title, hint, count, children }: { icon: ReactNode; title: string; hint: string; count: number; children: ReactNode }) {
  const [open, setOpen] = useState(true);
  return (
    <section className="qgroup">
      <button className="qg-h" onClick={() => setOpen(o => !o)} aria-expanded={open}>
        {icon}<b>{title}</b><span className="count">{count}</span><span className="muted small">{hint}</span>
        <span className="right muted">{open ? <Ic.Caret size={12} /> : <Ic.Chevron size={12} />}</span>
      </button>
      {open && <div>{children}</div>}
    </section>
  );
}

function ForYou({ mine, setMine }: { mine: boolean; setMine: (b: boolean) => void }) {
  const t = useT();
  const { lines, schema } = useCtx();
  const meId = useMeId();
  const { seeAll } = usePerms();
  const live = lines.filter(l => !l.deletedAt && l.type !== 'target' && (mine || !seeAll ? l.fields.owner === meId : true));
  const blocked = live.filter(l => stageKind(schema, l) === 'blocked');
  const quiet = live.filter(l => stageKind(schema, l) === 'open' && Date.now() - +new Date(l.updatedAt) > WEEK);
  return (
    <>
      {seeAll && <div className="seg" role="group"><button className={mine ? 'on' : ''} onClick={() => setMine(true)}>{t('inbox.mine')}</button>
        <button className={!mine ? 'on' : ''} onClick={() => setMine(false)}>{t('inbox.everyone')}</button></div>}
      {blocked.length > 0 && <QGroup icon={<Ic.Target />} title={t('inbox.blocked')} hint={t('inbox.blocked.hint')} count={blocked.length}>{blocked.map(l => <QRow key={l.id} line={l} />)}</QGroup>}
      {quiet.length > 0 && <QGroup icon={<Ic.Refresh />} title={t('inbox.quiet')} hint={t('inbox.quiet.hint')} count={quiet.length}>{quiet.map(l => <QRow key={l.id} line={l} />)}</QGroup>}
      {!blocked.length && !quiet.length && <p className="muted">{t('inbox.empty')}</p>}
    </>
  );
}

// ------------------------------------------------------------------ Activity
const dayLabel = (k: string) => new Date(k + 'T12:00:00').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });

function Activity() {
  const t = useT();
  const ws = useWorkspace();
  const { byId, entity } = useCtx();
  const allActivity = useData(s => s.activity);
  const meId = useMeId();
  const { seeAll } = usePerms();
  const activity = useMemo(() => seeAll ? allActivity : allActivity.filter(e => e.actorId === meId || byId.get(e.lineId)?.fields.owner === meId), [allActivity, seeAll, meId, byId]);
  const members = useData(s => s.members);
  const openDetail = useUI(s => s.openDetail);
  const [kind, setKind] = useState<'all' | ActivityEvent['kind']>('all');
  const [range, setRange] = useState<1 | 7 | 30 | 0>(7);
  const [person, setPerson] = useState<string | null>(null);
  const [mode, setMode] = useState<'dp' | 'd'>('dp');
  const [shut, setShut] = useState<Record<string, boolean>>({});

  const events = useMemo(() => {
    const start = new Date(); start.setHours(0, 0, 0, 0);
    const from = range === 0 ? 0 : +start - (range - 1) * 864e5;
    return activity.filter(e => +new Date(e.at) >= from && (kind === 'all' || e.kind === kind) && (!person || e.actorId === person))
      .sort((a, b) => b.at.localeCompare(a.at));
  }, [activity, kind, range, person]);

  const days = useMemo(() => {
    const m = new Map<string, ActivityEvent[]>();
    events.forEach(e => { const k = new Date(e.at).toLocaleDateString('en-CA'); m.set(k, [...(m.get(k) ?? []), e]); });
    return [...m.entries()];
  }, [events]);

  const Seg = <T extends string | number>({ value, set, items }: { value: T; set: (v: T) => void; items: [T, string][] }) => (
    <div className="seg" role="group">{items.map(([v, l]) => <button key={String(v)} className={value === v ? 'on' : ''} onClick={() => set(v)}>{l}</button>)}</div>
  );
  const allShut = days.length > 0 && days.every(([d]) => shut[d]);

  const summary = (list: ActivityEvent[]) => {
    const del = list.filter(e => e.kind === 'deleted').length, ch = list.length - del;
    return `${ch} ${ch === 1 ? 'change' : 'changes'}${del ? `, ${del} deleted` : ''}`;
  };
  const line = (e: ActivityEvent) => {
    const l = byId.get(e.lineId);
    const verb = { added: 'Added', changed: 'Changed', comment: 'Commented on', deleted: 'Deleted' }[e.kind];
    return (
      <div className="ev" key={e.id}>
        <span className="mono muted ev-t">{new Date(e.at).toLocaleTimeString('en-GB', { hour: 'numeric', minute: '2-digit', hour12: true })}</span>
        <span className="dot" style={{ background: 'var(--blue-d)' }} />
        <div className="ev-m"><span>{verb} {entity(l).toLowerCase()} <button className="ltitle inl" onClick={() => l && openDetail(l.id)}>{l?.title || 'Untitled'}</button></span>
          {e.tag && <span className="chip">{e.tag}</span>}
          {l && <div className="lcrumb">{[...pathTitles(byId, l), ws.name].join(' · ')}</div>}</div>
      </div>
    );
  };

  return (
    <>
      <div className="act-tools">
        <Popover trigger={(tg, o) => <button className="tbx" onClick={tg} aria-expanded={o}><span className="k">{t('act.groupBy')}</span> {mode === 'dp' ? t('act.dayPerson') : t('act.day')} <Ic.Caret size={12} /></button>}>
          {close => ([['dp', t('act.dayPerson')], ['d', t('act.day')]] as const).map(([v, l]) => (
            <button key={v} className="menu-item" onClick={() => { setMode(v); close(); }}>{l}{mode === v && <span className="right"><Ic.Check size={14} /></span>}</button>))}
        </Popover>
        <Seg value={kind} set={setKind} items={[['all', t('act.all')], ['changed', t('act.changes')], ['comment', t('act.comments')], ['added', t('act.added')], ['deleted', t('act.deleted')]]} />
        <Seg value={range} set={setRange} items={[[1, t('act.today')], [7, t('act.7d')], [30, t('act.30d')], [0, t('act.rangeAll')]]} />
        <Popover trigger={(tg, o) => <button className="tbx" onClick={tg} aria-expanded={o}><span className="k">{t('act.person')}:</span> {members.find(m => m.id === person)?.name ?? t('act.everyone')} <Ic.Caret size={12} /></button>}>
          {close => (<>
            <button className="menu-item" onClick={() => { setPerson(null); close(); }}>{t('act.everyone')}</button>
            {members.map(m => <button key={m.id} className="menu-item" onClick={() => { setPerson(m.id); close(); }}><Avatar id={m.id} size={18} />{m.name}{person === m.id && <span className="right"><Ic.Check size={14} /></span>}</button>)}
          </>)}
        </Popover>
        <button className="tbx" onClick={() => setShut(allShut ? {} : Object.fromEntries(days.map(([d]) => [d, true])))}>{allShut ? t('act.expand') : t('act.collapse')}</button>
      </div>
      {days.length === 0 && <p className="muted">{t('act.empty')}</p>}
      {days.map(([d, list]) => (
        <section className="qgroup" key={d}>
          <button className="qg-h" onClick={() => setShut(s => ({ ...s, [d]: !s[d] }))} aria-expanded={!shut[d]}>
            <b>{dayLabel(d)}</b><span className="count">{list.length}</span><span className="right muted">{shut[d] ? <Ic.Chevron size={12} /> : <Ic.Caret size={12} />}</span>
          </button>
          {!shut[d] && (mode === 'd' ? list.map(line)
            : [...new Set(list.map(e => (e.via === 'agent' ? 'agent' : e.actorId)))].map(a => {
              const mine = list.filter(e => (e.via === 'agent' ? 'agent' : e.actorId) === a);
              return <div className="ev-person" key={a}><div className="ev-ph">{a === 'agent' ? <span className="av agent">AI</span> : <Avatar id={a} />}<b>{a === 'agent' ? t('ik.agent') : members.find(m => m.id === a)?.name}</b><span className="muted small">{summary(mine)}</span></div>{mine.map(line)}</div>;
            }))}
        </section>
      ))}
    </>
  );
}

// ------------------------------------------------------------------ Notifications
function Notifications() {
  const t = useT();
  const { byId, entity } = useCtx();
  const members = useData(s => s.members);
  const list = useNotifications();
  const { notifRead, markRead, openDetail } = useUI();
  const [unreadOnly, setUnreadOnly] = useState(false);
  const shown = unreadOnly ? list.filter(e => !notifRead[e.id]) : list;
  return (
    <>
      <div className="act-tools">
        <button className={'tbx' + (unreadOnly ? ' on-green' : '')} aria-pressed={unreadOnly} onClick={() => setUnreadOnly(u => !u)}>{t('notif.unreadOnly')}</button>
        <button className="tbx" onClick={() => markRead(list.map(e => e.id))}>{t('notif.markAll')}</button>
      </div>
      {shown.length === 0 && <p className="muted">{t('notif.empty')}</p>}
      {shown.map(e => {
        const l = byId.get(e.lineId);
        return (
          <button key={e.id} className={'notif' + (notifRead[e.id] ? '' : ' unread')} onClick={() => { markRead([e.id]); if (l) openDetail(l.id); }}>
            <Avatar id={e.actorId} />
            <div><div><b>{members.find(m => m.id === e.actorId)?.name}</b> {e.kind === 'comment' ? t('notif.mentioned') : t('notif.assigned')} {entity(l).toLowerCase()} <b>{l?.title}</b></div>
              <div className="muted mono small">{new Date(e.at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true })}</div></div>
          </button>
        );
      })}
    </>
  );
}

// ------------------------------------------------------------------ page
export function Inbox() {
  const t = useT();
  const ws = useWorkspace();
  const me = useMe();
  const meId = useMeId();
  const { lines, schema } = useCtx();
  const notifs = useNotifications();
  const read = useUI(s => s.notifRead);
  const [tab, setTab] = useState<Tab>('foryou');
  const [mine, setMine] = useState(true);
  const blockedMine = lines.filter(l => !l.deletedAt && l.type !== 'target' && l.fields.owner === meId && stageKind(schema, l) === 'blocked').length;
  const h = new Date().getHours();
  const greet = t(h < 12 ? 'inbox.greet.morning' : h < 18 ? 'inbox.greet.afternoon' : 'inbox.greet.evening');
  const name = me?.name.split(' ')[0] ?? '';
  const sentence = blockedMine ? t('inbox.sentence', { n: '\u0000' }).split('\u0000') : null;
  const forYouCount = lines.filter(l => !l.deletedAt && l.type !== 'target' && l.fields.owner === meId &&
    (stageKind(schema, l) === 'blocked' || (stageKind(schema, l) === 'open' && Date.now() - +new Date(l.updatedAt) > WEEK))).length;
  const unread = notifs.filter(e => !read[e.id]).length;

  return (
    <div className="inbox">
      <div className="inbox-top"><span className="cap">{t('inbox.title')}</span>
        <span className="muted small">{me?.role === 'member' ? t('inbox.note.member') : t('inbox.note.admin')}</span></div>
      <h1 className="greet">{greet}, {name}. {sentence ? <>{sentence[0]}<span className="acc">{blockedMine}</span>{sentence[1]}</> : t('inbox.clear')}</h1>
      <div className="wspills"><span className="pill dark">{t('inbox.allWs')}</span>
        <span className="pill"><span className="wsic sm"><Ic.Layers size={11} /></span>{ws.name}</span></div>
      <div className="tabs" role="tablist">
        {([['foryou', t('inbox.tab.foryou'), forYouCount], ['activity', t('inbox.tab.activity'), 0], ['notifs', t('inbox.tab.notifs'), unread]] as const).map(([k, l, n]) => (
          <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}{n > 0 && <span className="count">{n}</span>}</button>))}
      </div>
      {tab === 'foryou' && <ForYou mine={mine} setMine={setMine} />}
      {tab === 'activity' && <Activity />}
      {tab === 'notifs' && <Notifications />}
    </div>
  );
}
