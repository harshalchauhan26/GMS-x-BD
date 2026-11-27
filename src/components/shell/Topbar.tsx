import { useUI } from '../../store/ui';
import { useT } from '../../lib/t';
import { useActivePipeline } from '../../lib/pipeline';
import { useData, liveLines } from '../../data/store';
import { useWorkspace, useWorkspaces } from '../../data/workspaces';
import { Popover } from '../menus/Popover';
import { DepthSeg, FilterMenu, GroupMenu, ShowMenu, SortMenu } from '../menus/ViewMenus';
import { saveCurrentView } from '../../lib/saved-views';
import { useUnreadCount } from '../../lib/activity';
import * as Ic from './Icons';

export function Topbar() {
  const t = useT();
  const schema = useData(s => s.schema);
  const lines = useData(s => s.lines);
  const { toggleSidebar, setDrawer, drawerOpen, sidebarCollapsed, layout, container, level, canvas, setView, setPipeline, search, setSearch, detailId, openDetail, page, setPage } = useUI();
  const unread = useUnreadCount();
  const ws = useWorkspace();
  const { workspaces, switchTo } = useWorkspaces();
  const { openDialog, openSettings, selectMode, setSelectMode } = useUI();
  const { options, pipeline } = useActivePipeline();
  const ent = (k: string) => schema.entities.find(e => e.key === k)!;
  const levelEntity = ent(level);
  const live = liveLines(lines);
  const count = (k: string) => live.filter(l => l.type === k).length;
  const onHamb = () => (window.matchMedia('(max-width:900px)').matches ? setDrawer(!drawerOpen) : toggleSidebar());
  const standard = layout === 'standard';
  const onDeals = page === 'roadmap' && !detailId;   // deal search, level and saved views only mean something on the deals page

  const views = [
    { key: 'standard', label: t('view.standard'), desc: t('view.standard.d') },
    { key: 'indent', label: t('view.indent'), desc: t('view.indent.d') },
    { key: 'flowchart', label: t('view.flowchart'), desc: t('view.flowchart.d', { plural: ent('deal').plural, child: ent('action').plural.toLowerCase() }) },
  ] as const;

  return (
    <header className="topbar">
      <div className="tb1">
        <button className={'hamb' + (sidebarCollapsed ? ' inv' : '')} onClick={onHamb} aria-label={t('nav.expand')}><Ic.Menu /></button>
        <button className="backb" onClick={() => openDetail(null)} disabled={!detailId} aria-label={t('nav.back')}><Ic.Back /></button>
        <Popover trigger={(toggle, open) => (
          <button className="tbx wsbtn" onClick={toggle} aria-expanded={open}><span className="wsic"><Ic.Layers size={13} /></span><span className="lbl">{ws.name}</span><Ic.Caret size={12} /></button>
        )}>
          {close => (<>
            <div className="cap">{t('ws.switch')}</div>
            {workspaces.map(w => (
              <button key={w.id} className="menu-item" onClick={() => { void switchTo(w.id); close(); }}>
                <span className="wsic sm"><Ic.Layers size={11} /></span>{w.name}{w.id === ws.id && <span className="right"><Ic.Check size={14} /></span>}
              </button>
            ))}
            <button className="menu-item" onClick={() => { openDialog('workspace'); close(); }}><Ic.Plus size={14} />{t('cr.workspace')}</button>
            <div className="menu-sep" />
            <button className="menu-item" onClick={() => { openSettings('workspace'); close(); }}><Ic.Gear size={14} />{t('nav.settings')}</button>
            <button className="menu-item" onClick={() => { openSettings('members'); close(); }}><Ic.Key size={14} />{t('set.tab.members')}</button>
            <button className="menu-item" onClick={() => { openDialog('trash'); close(); }}><Ic.Trash size={14} />{t('nav.trash')}</button>
          </>)}
        </Popover>
        {onDeals && <Popover trigger={(toggle, open) => (
          <button className="tbx lvlbtn" onClick={toggle} aria-expanded={open}><span className="lbl">{levelEntity.plural}</span><span className="count">{count(level)}</span><Ic.Caret size={12} /></button>
        )}>
          {close => (['deal', 'action'] as const).map(k => (
            <button key={k} className="menu-item" onClick={() => { setView({ level: k }); close(); }}>
              {ent(k).plural}<span className="count right">{count(k)}</span>
            </button>
          ))}
        </Popover>}
        <Popover trigger={(toggle, open) => (
          <button className="topcreate" onClick={toggle} aria-expanded={open} aria-haspopup="menu" aria-label={t('top.create')}><Ic.Plus size={14} /><span className="lbl">{t('top.create')}</span></button>
        )}>
          {close => {
            const seg = schema.fields.find(f => f.key === schema.metrics.color);
            const rows: { key: Parameters<typeof openDialog>[0]; chip: string; label: string; cls: string }[] = [
              { key: 'deal', chip: ent('deal').label.toUpperCase(), label: t('cr.new', { name: ent('deal').label.toLowerCase() }), cls: 'dark' },
              { key: 'action', chip: ent('action').label.toUpperCase(), label: t('cr.new', { name: ent('action').label.toLowerCase() }), cls: 'green' },
              ...(seg ? [{ key: 'segment' as const, chip: seg.label.toUpperCase(), label: t('cr.new', { name: seg.label.toLowerCase() }), cls: 'gray' }] : []),
              { key: 'target', chip: ent('target').label.toUpperCase(), label: t('cr.new', { name: ent('target').label.toLowerCase() }), cls: 'pink' },
              { key: 'outline', chip: t('cr.outline.chip'), label: t('cr.outline'), cls: 'violet' },
              { key: 'thoughts', chip: t('cr.thoughts.chip'), label: t('cr.thoughts'), cls: 'violet' },
            ];
            return (<>
              {rows.map(r => <button key={String(r.key)} className="menu-item create-row" onClick={() => { openDialog(r.key); close(); }}><span className={'ctype ' + r.cls}>{r.chip}</span>{r.label}</button>)}
              <div className="menu-sep" />
              <button className="menu-item create-row" onClick={() => { openDialog('workspace'); close(); }}><span className="ctype dark">{t('cr.workspace.chip')}</span>{t('cr.workspace')}</button>
            </>);
          }}
        </Popover>
        <span className="tb-break" aria-hidden="true" />
        <div className="grow" />
        {onDeals && <button className={'tbx sq' + (selectMode ? ' active' : '')} aria-pressed={selectMode} onClick={() => setSelectMode(!selectMode)} aria-label={t('top.multiselect')} title={t('top.multiselect')}><Ic.Checklist /></button>}
        <button className="tbx bell" onClick={() => setPage('inbox')} aria-label={unread ? `${t('top.inbox')}, ${unread} unread` : t('top.inbox')}><Ic.Bell />{unread > 0 && <span className="udot" />}<span className="lbl">{t('top.inbox')}</span></button>
        {onDeals && <button className="save" onClick={saveCurrentView}><Ic.Bookmark /><span className="lbl">{t('top.saveView')}</span></button>}
        {onDeals && <label className="tbx search"><Ic.Search /><input placeholder={t('top.search', { plural: levelEntity.plural.toLowerCase() })} aria-label="Search" value={search} onChange={e => setSearch(e.target.value)} /></label>}
      </div>
      {page === 'roadmap' && !detailId && <div className="tb2">
        <div className="vc">
          {pipeline && (
            <Popover trigger={(toggle, open) => (
              <button className="tbx" onClick={toggle} aria-expanded={open}><span className="k">{t('top.pipeline')}:</span> {pipeline.label} <Ic.Caret size={12} /></button>
            )}>
              {close => (<>
                <div className="cap">{t('top.pipeline')}</div>
                {options.map(p => (
                  <button key={p.key} className="menu-item" onClick={() => { setPipeline(level, p.key); close(); }}>
                    {p.label}{p.key === pipeline.key && <span className="right"><Ic.Check size={14} /></span>}
                  </button>
                ))}
              </>)}
            </Popover>
          )}
          <GroupMenu />
          <Popover trigger={(toggle, open) => (
            <button className="tbx" onClick={toggle} aria-expanded={open}><span className="k">{t('top.view')}:</span> {views.find(v => v.key === layout)!.label} <Ic.Caret size={12} /></button>
          )}>
            {close => views.map(v => (
              <button key={v.key} className="menu-item two" onClick={() => { setView({ layout: v.key }); close(); }}>
                <span><b>{v.label}</b><span className="sub">{v.desc}</span></span>
                {v.key === layout && <span className="right"><Ic.Check size={14} /></span>}
              </button>
            ))}
          </Popover>
          <div className={'seg' + (standard ? '' : ' off')} role="group" title={standard ? undefined : t('top.indentBoard')}>
            <button className={container === 'board' ? 'on' : ''} disabled={!standard} onClick={() => setView({ container: 'board' })}>{t('top.board')}</button>
            <button className={container === 'list' ? 'on' : ''} disabled={!standard} onClick={() => setView({ container: 'list' })}>{t('top.list')}</button>
          </div>
          <button className={'tbx cv-tog' + (canvas || layout === 'flowchart' ? ' on' : '')} aria-pressed={canvas || layout === 'flowchart'} disabled={layout === 'flowchart'} title={layout === 'flowchart' ? t('top.canvasFlow') : t('top.canvasTip')} onClick={() => setView({ canvas: !canvas })}>{t('top.canvas')}</button>
          <span className="div" />
          <SortMenu />
          <FilterMenu />
          <ShowMenu />
          <DepthSeg />
          <button className="tbx sq tb-help" onClick={() => openDialog('help')} aria-label={t('top.help')} title={t('top.help')}><Ic.Help /></button>
        </div>
      </div>}
    </header>
  );
}
