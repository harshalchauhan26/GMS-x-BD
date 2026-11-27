import { create } from 'zustand';
import { defaultWorkspace } from '../config/schema';
import { defaultConfig, useUI } from '../store/ui';
import { useData } from './store';

export interface Company { id: string; name: string; about: string; keySet: boolean }
export interface Workspace { id: string; name: string; companyId: string }

interface WS {
  workspaces: Workspace[];
  companies: Company[];
  activeId: string;
  add: (name: string, companyId: string) => Workspace;
  update: (id: string, patch: Partial<Omit<Workspace, 'id'>>) => void;
  addCompany: (name: string) => Company;
  updateCompany: (id: string, patch: Partial<Omit<Company, 'id'>>) => void;
  removeCompany: (id: string) => boolean;      // false when a workspace still uses it
  switchTo: (id: string) => Promise<void>;
}

function load<T>(k: string, d: T): T { try { return JSON.parse(localStorage.getItem(k) ?? '') as T; } catch { return d; } }
/** Team mode sets this: workspace and company lists are then saved for the whole company, not just this browser. */
export const orgSink: { save: null | ((kind: 'workspace' | 'company', list: { id: string }[]) => void) } = { save: null };
function save(k: string, v: unknown) {
  try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage unavailable */ }
  if (k === 'bd.workspaces') orgSink.save?.('workspace', v as { id: string }[]);
  if (k === 'bd.companies') orgSink.save?.('company', v as { id: string }[]);
}
const rid = (p: string) => p + Math.random().toString(36).slice(2, 7);

/** Earlier versions stored a company name on the workspace; turn those into company records. */
function migrate(): { workspaces: Workspace[]; companies: Company[] } {
  const companies = load<Company[]>('bd.companies', [{ id: 'c1', name: defaultWorkspace.org, about: '', keySet: false }]);
  const raw = load<{ id: string; name: string; companyId?: string; company?: string }[]>('bd.workspaces', [{ id: 'w1', name: defaultWorkspace.name, company: defaultWorkspace.org }]);
  const workspaces = raw.map(w => {
    if (w.companyId) return { id: w.id, name: w.name, companyId: w.companyId };
    let c = companies.find(x => x.name === w.company);
    if (!c) { c = { id: rid('c'), name: w.company || defaultWorkspace.org, about: '', keySet: false }; companies.push(c); }
    return { id: w.id, name: w.name, companyId: c.id };
  });
  return { workspaces, companies };
}

/** Workspaces and companies are app-level; each workspace's schema and data are stored separately by the repo. */
export const useWorkspaces = create<WS>((set, get) => ({
  ...migrate(),
  activeId: load('bd.activeWs', 'w1'),
  add: (name, companyId) => {
    const w = { id: rid('w'), name, companyId };
    const workspaces = [...get().workspaces, w];
    save('bd.workspaces', workspaces); set({ workspaces });
    return w;
  },
  update: (id, patch) => {
    const workspaces = get().workspaces.map(w => (w.id === id ? { ...w, ...patch } : w));
    save('bd.workspaces', workspaces); set({ workspaces });
  },
  addCompany: (name) => {
    const c = { id: rid('c'), name, about: '', keySet: false };
    const companies = [...get().companies, c];
    save('bd.companies', companies); set({ companies });
    return c;
  },
  updateCompany: (id, patch) => {
    const companies = get().companies.map(c => (c.id === id ? { ...c, ...patch } : c));
    save('bd.companies', companies); set({ companies });
  },
  removeCompany: (id) => {
    if (get().workspaces.some(w => w.companyId === id) || get().companies.length < 2) return false;
    const companies = get().companies.filter(c => c.id !== id);
    save('bd.companies', companies); set({ companies });
    return true;
  },
  switchTo: async (id) => {
    if (id === get().activeId) return;
    save('bd.activeWs', id); set({ activeId: id });
    useUI.getState().applyConfig(defaultConfig(), null);
    useUI.setState({ collapsed: {}, detailId: null, popupId: null, page: 'roadmap', selected: {}, selectMode: false, dialog: null });
    await useData.getState().init(id);
  },
}));

export const useWorkspace = () => useWorkspaces(s => s.workspaces.find(w => w.id === s.activeId) ?? s.workspaces[0]);
export const useCompany = () => useWorkspaces(s => {
  const w = s.workspaces.find(x => x.id === s.activeId) ?? s.workspaces[0];
  return s.companies.find(c => c.id === w.companyId) ?? s.companies[0];
});

/** Text handed to AI calls: who the company is and which workspace the work is in. */
export const aiContext = () => {
  const s = useWorkspaces.getState();
  const w = s.workspaces.find(x => x.id === s.activeId) ?? s.workspaces[0];
  const c = s.companies.find(x => x.id === w.companyId);
  return `${c?.name ?? ''}${c?.about ? ': ' + c.about : ''}. Workspace: ${w.name}`;
};
