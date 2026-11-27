import { useEffect, useRef, useState } from 'react';
import { useUI } from '../../store/ui';
import { useT } from '../../lib/t';
import { signOut, useCloud } from '../../data/cloud';
import { useData, liveLines, trashCount } from '../../data/store';
import { useWorkspaces } from '../../data/workspaces';
import { useMe } from '../../lib/me';
import { Popover } from '../menus/Popover';
import { Avatar } from '../chips/Avatar';
import { threadThemes } from '../../config/schema';
import * as Ic from './Icons';
import { SavedViews } from './SavedViews';

export function Sidebar() {
  const t = useT();
  const dealCount = useData(s => liveLines(s.lines).filter(l => l.type === 'deal').length);
  const trashN = useData(s => trashCount(s));
  const { workspaces, activeId, switchTo } = useWorkspaces();
  const openDialog = useUI(s => s.openDialog);
  const openSettings = useUI(s => s.openSettings);
  const me = useMe();
  const members = useData(s => s.members);
  const setMeId = useUI(s => s.setMeId);
  const team = useCloud(s => s.status === 'ready'), cloudEmail = useCloud(s => s.email);
  const addSection = useData(s => s.addSection);
  const setRenameId = useUI(s => s.setRenameId);
  const page = useUI(s => s.page);
  const setPage = useUI(s => s.setPage);
  const { theme, setTheme, toggleSidebar, drawerOpen, sidebarCollapsed } = useUI();
  const [themeOpen, setThemeOpen] = useState(false);
  const aside = useRef<HTMLElement>(null);
  // hidden (collapsed, or a closed drawer on small screens) means out of the tab order and the accessibility tree
  useEffect(() => {
    const mq = window.matchMedia('(max-width:900px)');
    const apply = () => { if (aside.current) (aside.current as HTMLElement & { inert: boolean }).inert = mq.matches ? !drawerOpen : sidebarCollapsed; };
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [drawerOpen, sidebarCollapsed]);
  const cur = threadThemes.find(x => x.key === theme) ?? threadThemes[0];

  return (
    <aside ref={aside} className={'side' + (drawerOpen ? ' open' : '') + (sidebarCollapsed ? ' collapsed' : '')} aria-label="Sidebar">
      <div className="sd-brand">
        <Ic.ThreadMark />
        <div>
          <div className="sd-word">{t('brand.name')}</div>
          <div className="sd-tag">{t('brand.tag')}</div>
        </div>
        <button className="sd-pin" onClick={toggleSidebar} aria-label={t('nav.collapse')} title={t('nav.collapse')}><Ic.Menu /></button>
      </div>

      <nav className="sd-links">
        <button className={'sd-link' + (page === 'inbox' ? ' on' : '')} onClick={() => setPage('inbox')}><Ic.Inbox />{t('nav.inbox')}</button>
        <button className={'sd-link' + (page === 'intake' ? ' on' : '')} onClick={() => setPage('intake')}><Ic.Chat />{t('nav.intake')}</button>
        <button className={'sd-link' + (page === 'transcripts' ? ' on' : '')} onClick={() => setPage('transcripts')}><Ic.Folder />{t('nav.transcripts')}</button>
        <button className={'sd-link' + (page === 'insights' ? ' on' : '')} onClick={() => setPage('insights')}><Ic.Chart />{t('nav.insights')}</button>
        <button className={'sd-link' + (page === 'targets' ? ' on' : '')} onClick={() => setPage('targets')}><span className="tgt"><Ic.Target /></span>{t('nav.targets')}</button>
      </nav>

      <div className="cap sd-cap">{t('nav.workspaces')}</div>
      {workspaces.map(w => {
        const active = w.id === activeId;
        return (
          <div className="sw-grp" key={w.id}>
            <button className={'sw-head' + (active && page === 'roadmap' ? ' active' : '')} onClick={() => (active ? setPage('roadmap') : void switchTo(w.id))}>
              <span className="tri">{active ? <Ic.Caret size={12} /> : <Ic.Chevron size={12} />}</span>
              <span className="wsic"><Ic.Layers size={13} /></span>
              <span className="sw-name">{w.name}</span>
              {active && <span className="count">{dealCount}</span>}
            </button>
            {active && <SavedViews />}
          </div>
        );
      })}

      <div className="grow" />

      <div className="sd-foot">
        <button className="sd-link" onClick={() => openDialog('workspace')}><Ic.Plus />{t('nav.newWorkspace')}</button>
        <button className="sd-link" onClick={() => setRenameId(addSection(t('sv.sectionDefault')).id)}><Ic.Folder />{t('nav.newSection')}</button>
        <button className="sd-link" onClick={() => openSettings('workspace')}><Ic.Gear />{t('nav.settings')}</button>
        <div className="th-wrap">
          <button className="sd-link" onClick={() => setThemeOpen(o => !o)} aria-expanded={themeOpen}>
            <span className="th-sw" />{t('nav.yourThread')}<span className="mono right">{cur.label}</span>
          </button>
          {themeOpen && (
            <div className="pop th-pop" role="menu">
              <div className="cap">YOUR THREAD</div>
              {threadThemes.map(x => (
                <button key={x.key} role="menuitemradio" aria-checked={x.key === theme} className="menu-item"
                  onClick={() => { setTheme(x.key); setThemeOpen(false); }}>
                  <span className="dot" style={{ background: x.thread }} />{x.label}
                  {x.key === theme && <span className="right"><Ic.Check size={14} /></span>}
                </button>
              ))}
            </div>
          )}
        </div>
        <button className="sd-link" onClick={() => openDialog('trash')}><Ic.Trash />{t('nav.trash')}<span className="mono right">{trashN}</span></button>
        <div className="sd-me">
          {me && <Popover direction="up" trigger={(toggle, open) => (
            <button className="who-btn" onClick={toggle} aria-expanded={open} aria-label={t('user.switch')} title={t('user.switch')}>
              <Avatar id={me.id} /><span className="who"><b>{me.name.split(' ')[0]}</b><span>{t(('mem.' + me.role) as 'mem.owner')}</span></span>
            </button>
          )}>
            {close => (team ? <>
              <div className="cap">{t('auth.signedInAs')}</div>
              <div className="menu-item static"><Avatar id={me.id} size={18} /><span>{me.name}<span className="muted small block">{cloudEmail}</span></span></div>
              <button className="menu-item" onClick={() => { close(); void signOut(); }}><Ic.Out />{t('auth.signOut')}</button>
            </> : <>
              <div className="cap">{t('user.switch')}</div>
              {members.map(m => <button key={m.id} className="menu-item" onClick={() => { setMeId(m.id); close(); }}><Avatar id={m.id} size={18} />{m.name}<span className="right muted small">{t(('mem.' + m.role) as 'mem.owner')}</span></button>)}
            </>)}
          </Popover>}
          <span className="grow" />
          {team && <button className="ico sd-out" aria-label={t('auth.signOut')} title={t('auth.signOut')} onClick={() => void signOut()}><Ic.Out /></button>}
        </div>
        <div className="sd-build">{t('build')}</div>
      </div>
    </aside>
  );
}
