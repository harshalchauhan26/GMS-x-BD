import { useData } from '../data/store';
import { defaultLabels } from '../config/schema';
import { getConfig, useUI } from '../store/ui';
import type { SavedView } from '../data/types';

const lbl = (k: keyof typeof defaultLabels) => useData.getState().schema.labels[k] ?? defaultLabels[k];

/** "Indent by Segment" style default name, from current config. */
export function autoName() {
  const { schema } = useData.getState();
  const c = getConfig();
  const layout = lbl(('view.' + c.layout) as 'view.standard');
  const g = c.groupBy === 'none' ? '' : c.groupBy === 'stage' ? lbl('menu.stage') : c.groupBy === 'type' ? lbl('menu.type') : schema.fields.find(f => f.key === c.groupBy)?.label ?? '';
  return g ? lbl('sv.autoName').replace('{layout}', layout).replace('{group}', g) : layout;
}

/** Save view button: update the active view in place, otherwise create one and make it active. */
export function saveCurrentView() {
  const d = useData.getState(), ui = useUI.getState();
  const active = d.views.find(v => v.id === ui.activeViewId && !v.deletedAt);
  if (active) { d.updateView(active.id, { config: getConfig() }); return active.id; }
  const v = d.saveView(autoName(), getConfig());
  ui.applyConfig(v.config, v.id);
  return v.id;
}

export const openView = (v: SavedView) => useUI.getState().applyConfig(v.config, v.id);
export const sameConfig = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
