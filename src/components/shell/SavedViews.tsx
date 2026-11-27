import { useState } from 'react';
import { useData } from '../../data/store';
import type { SavedView, Section } from '../../data/types';
import { pickConfig, useUI } from '../../store/ui';
import { useT } from '../../lib/t';
import { autoName, openView, sameConfig } from '../../lib/saved-views';
import { getConfig } from '../../store/ui';
import { Popover } from '../menus/Popover';
import * as Ic from './Icons';

function RenameInput({ value, onDone }: { value: string; onDone: (v: string) => void }) {
  const [v, setV] = useState(value);
  return <input autoFocus className="sv-rename" value={v} onFocus={e => e.currentTarget.select()} onChange={e => setV(e.target.value)}
    onBlur={() => onDone(v.trim() || value)} onKeyDown={e => { if (e.key === 'Enter') onDone(v.trim() || value); if (e.key === 'Escape') onDone(value); }} />;
}

function ViewRow({ v, sections }: { v: SavedView; sections: Section[] }) {
  const t = useT();
  const { activeViewId, renameId, setRenameId } = useUI();
  const live = useUI(s => JSON.stringify(pickConfig(s)));
  const { updateView } = useData.getState();
  const active = activeViewId === v.id;
  const draft = active && live !== JSON.stringify(v.config);
  if (renameId === v.id) return <div className="sv-row"><RenameInput value={v.name} onDone={n => { updateView(v.id, { name: n }); setRenameId(null); }} /></div>;
  return (
    <div className={'sv-wrap' + (active ? ' active' : '')}>
      <button className={'sv-row' + (active ? ' active' : '') + (draft ? ' draft' : '')} onClick={() => openView(v)} title={v.name}>
        {active ? null : <Ic.Checklist size={14} />}<span className="sv-name">{v.name}</span>{active && <Ic.Bookmark size={14} />}
      </button>
      <Popover align="right" trigger={(toggle, open) => <button className="ico sv-more" onClick={toggle} aria-expanded={open} aria-label="View options">…</button>}>
        {close => (<>
          <button className="menu-item" onClick={() => { setRenameId(v.id); close(); }}>{t('sv.rename')}</button>
          {sections.length > 0 && <div className="cap">{t('sv.moveTo')}</div>}
          {v.sectionId && <button className="menu-item" onClick={() => { updateView(v.id, { sectionId: null }); close(); }}>{t('sv.noSection')}</button>}
          {sections.filter(s => s.id !== v.sectionId).map(s => (
            <button key={s.id} className="menu-item" onClick={() => { updateView(v.id, { sectionId: s.id }); close(); }}><Ic.Folder size={14} />{s.name}</button>
          ))}
          <button className="menu-item danger" onClick={() => { updateView(v.id, { deletedAt: new Date().toISOString() }); if (active) useUI.setState({ activeViewId: null }); close(); }}>{t('sv.delete')}</button>
        </>)}
      </Popover>
    </div>
  );
}

/** Saved views and sections under the workspace row. */
export function SavedViews() {
  const t = useT();
  const views = useData(s => s.views.filter(v => !v.deletedAt));
  const sections = useData(s => s.sections.filter(x => !x.deletedAt));
  const { saveView, updateSection, deleteSection } = useData.getState();
  const { renameId, setRenameId } = useUI();
  const [shut, setShut] = useState<Record<string, boolean>>({});

  return (
    <div className="sv-list">
      {views.filter(v => !v.sectionId || !sections.some(s => s.id === v.sectionId)).map(v => <ViewRow key={v.id} v={v} sections={sections} />)}
      {sections.map(s => (
        <div className="sec" key={s.id}>
          {renameId === s.id
            ? <div className="sv-row"><RenameInput value={s.name} onDone={n => { updateSection(s.id, { name: n }); setRenameId(null); }} /></div>
            : (
              <div className="sv-wrap">
                <button className="sv-row sec-h" onClick={() => setShut(x => ({ ...x, [s.id]: !x[s.id] }))} aria-expanded={!shut[s.id]}>
                  <Ic.Folder size={14} /><span className="sv-name">{s.name}</span>{shut[s.id] ? <Ic.Chevron size={12} /> : <Ic.Caret size={12} />}
                </button>
                <Popover align="right" trigger={(toggle, open) => <button className="ico sv-more" onClick={toggle} aria-expanded={open} aria-label="Section options">…</button>}>
                  {close => (<>
                    <button className="menu-item" onClick={() => { setRenameId(s.id); close(); }}>{t('sv.rename')}</button>
                    <button className="menu-item danger" onClick={() => { deleteSection(s.id); close(); }}>{t('sv.delete')}</button>
                  </>)}
                </Popover>
              </div>
            )}
          {!shut[s.id] && <div className="sec-body">{views.filter(v => v.sectionId === s.id).map(v => <ViewRow key={v.id} v={v} sections={sections} />)}</div>}
        </div>
      ))}
      <button className="sv-add" onClick={() => { const v = saveView(autoName(), getConfig()); openView(v); }}>
        <Ic.Plus size={14} />{t('nav.saveCurrentView')}
      </button>
    </div>
  );
}
