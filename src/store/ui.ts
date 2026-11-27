import { create } from 'zustand';
import { threadThemes } from '../config/schema';

/** Everything a saved view persists. JSON-serialisable; keyed by field/stage keys, never labels. */
export interface ViewConfig {
  layout: 'standard' | 'indent' | 'flowchart';
  container: 'board' | 'list';
  level: 'deal' | 'action';
  pipelines: Record<string, string>; // entity -> selected pipeline key
  groupBy: string;                   // 'none' | 'stage' | 'type' | field key
  thenBy: string;
  sort: string;                      // 'manual' | 'title' | 'stage' | field key
  filters: Record<string, string[]>; // key -> allowed values
  show: Record<string, boolean>;     // overrides of FieldDef.showOnLine; 'stage' toggles the stage chip
  depth: 'none' | '1' | '2' | '3' | 'all';
  canvas: boolean;                   // show the current view on the pan/zoom canvas
  flowDir: 'lr' | 'tb';              // flowchart: left to right, or top down
}
export const defaultConfig = (): ViewConfig => ({
  layout: 'standard', container: 'board', level: 'deal', pipelines: {},
  groupBy: 'segment', thenBy: 'none', sort: 'manual', filters: {}, show: {}, depth: 'all', canvas: false, flowDir: 'lr',
});
const CONFIG_KEYS = Object.keys(defaultConfig()) as (keyof ViewConfig)[];

export type DialogKey = 'deal' | 'action' | 'segment' | 'target' | 'outline' | 'thoughts' | 'workspace' | 'trash' | 'settings' | 'help';
export type SettingsTab = 'workspace' | 'fields' | 'members' | 'companies' | 'keys';

interface UIState extends ViewConfig {
  sidebarCollapsed: boolean;
  drawerOpen: boolean;
  theme: string;
  search: string;
  collapsed: Record<string, boolean>;
  focusReq: { id: string; n: number } | null;
  popupId: string | null;
  activeViewId: string | null;
  meId: string;
  setMeId: (id: string) => void;
  /** A short message for the person (an edit refused, a sync problem). Clears itself. */
  notice: string | null;
  /** The month every page is narrowed to ("2026-11"), or null for all time. */
  month: string | null;
  setMonth: (m: string | null) => void;
  notify: (msg: string | null) => void;
  settingsTab: SettingsTab;
  openSettings: (tab: SettingsTab) => void;
  dialog: DialogKey | null;
  returnFocus: HTMLElement | null;   // where focus goes back to when the dialog closes
  openDialog: (d: DialogKey | null) => void;
  selectMode: boolean;
  selected: Record<string, boolean>;
  setSelectMode: (b: boolean) => void;
  toggleSelected: (id: string) => void;
  clearSelected: () => void;
  page: 'roadmap' | 'inbox' | 'targets' | 'intake' | 'insights' | 'transcripts';
  setPage: (p: 'roadmap' | 'inbox' | 'targets' | 'intake' | 'insights' | 'transcripts') => void;
  notifRead: Record<string, boolean>;
  markRead: (ids: string[]) => void;
  detailId: string | null;
  openDetail: (id: string | null) => void;
  renameId: string | null; // view or section being renamed inline in the sidebar
  setRenameId: (id: string | null) => void;
  setView: (p: Partial<ViewConfig>) => void;
  setPipeline: (entity: string, key: string) => void;
  setCollapsed: (id: string, v: boolean) => void;
  setCollapsedMany: (m: Record<string, boolean>) => void;
  focus: (id: string) => void;
  openPopup: (id: string | null) => void;
  toggleSidebar: () => void;
  setDrawer: (o: boolean) => void;
  setTheme: (k: string) => void;
  setSearch: (s: string) => void;
  applyConfig: (c: ViewConfig, viewId: string | null) => void;
}

function load<T>(k: string, d: T): T {
  try { return JSON.parse(localStorage.getItem(k) ?? '') as T; } catch { return d; }
}
function save(k: string, v: unknown) {
  try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage unavailable */ }
}

export function applyTheme(k: string) {
  const t = threadThemes.find(x => x.key === k) ?? threadThemes[0];
  const r = document.documentElement.style;
  r.setProperty('--thread', t.thread);
  r.setProperty('--thread-fill', t.fill);
  r.setProperty('--thread-text', t.text);
  r.setProperty('--thread-wash', t.wash);
}

export const useUI = create<UIState>((set) => ({
  ...defaultConfig(),
  sidebarCollapsed: load('bd.sbc', false),
  drawerOpen: false,
  theme: load('bd.theme', 'vermilion'),
  search: '',
  collapsed: {},
  focusReq: null,
  popupId: null,
  activeViewId: null,
  renameId: null,
  detailId: null,
  page: 'roadmap',
  meId: load('bd.me', 'm1'),
  setMeId: (meId) => { save('bd.me', meId); set({ meId }); },
  notice: null,
  month: load<string | null>('bd.month', null),
  setMonth: (month) => { save('bd.month', month); set({ month }); },
  notify: (notice) => { set({ notice }); if (notice) setTimeout(() => { if (useUI.getState().notice === notice) set({ notice: null }); }, 6000); },
  settingsTab: 'workspace',
  openSettings: (settingsTab) => { useUI.getState().openDialog('settings'); set({ settingsTab }); },
  dialog: null,
  returnFocus: null,
  openDialog: (dialog) => set(s => {
    // remember the control that opened it (for a menu item, the menu's trigger button, since the item disappears)
    const el = document.activeElement as HTMLElement | null;
    if (!dialog || s.dialog) return { dialog };           // closing, or switching inside an open dialog: keep the original return point
    return { dialog, returnFocus: (el?.closest('.popwrap')?.querySelector(':scope > button') as HTMLElement | null) ?? el };
  }),
  selectMode: false,
  selected: {},
  setSelectMode: (selectMode) => set(selectMode ? { selectMode } : { selectMode, selected: {} }),
  toggleSelected: (id) => set(s => { const n = { ...s.selected }; if (n[id]) delete n[id]; else n[id] = true; return { selected: n }; }),
  clearSelected: () => set({ selected: {} }),
  setPage: (page) => set({ page, detailId: null, popupId: null }),
  notifRead: load('bd.notifRead', {}),
  markRead: (ids) => set(s => { const n = { ...s.notifRead, ...Object.fromEntries(ids.map(i => [i, true])) }; save('bd.notifRead', n); return { notifRead: n }; }),
  openDetail: (detailId) => set({ detailId, popupId: null }),
  setRenameId: (renameId) => set({ renameId }),
  setView: (p) => set(p),
  setPipeline: (entity, key) => set(s => ({ pipelines: { ...s.pipelines, [entity]: key } })),
  setCollapsed: (id, v) => set(s => ({ collapsed: { ...s.collapsed, [id]: v } })),
  setCollapsedMany: (m) => set({ collapsed: m }),
  focus: (id) => set(s => ({ focusReq: { id, n: (s.focusReq?.n ?? 0) + 1 } })),
  openPopup: (id) => set({ popupId: id }),
  toggleSidebar: () => set(s => { save('bd.sbc', !s.sidebarCollapsed); return { sidebarCollapsed: !s.sidebarCollapsed }; }),
  setDrawer: (o) => set({ drawerOpen: o }),
  setTheme: (k) => { save('bd.theme', k); applyTheme(k); set({ theme: k }); },
  setSearch: (search) => set({ search }),
  applyConfig: (c, viewId) => set({ ...defaultConfig(), ...c, activeViewId: viewId }),
}));

export const pickConfig = (s: ViewConfig): ViewConfig =>
  Object.fromEntries(CONFIG_KEYS.map(k => [k, s[k]])) as unknown as ViewConfig;
export const getConfig = () => pickConfig(useUI.getState());
