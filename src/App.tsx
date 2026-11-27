import { useEffect, useSyncExternalStore } from 'react';
import { Sidebar } from './components/shell/Sidebar';
import { Topbar } from './components/shell/Topbar';
import { MonthBar } from './components/shell/MonthBar';
import { applyTheme, useUI } from './store/ui';
import { useData } from './data/store';
import { useWorkspaces } from './data/workspaces';
import { dismissStorage, getStorageState, subscribeStorage } from './data/repo';
import { DetailPage } from './components/detail/Detail';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Inbox } from './pages/Inbox/Inbox';
import { Intake } from './pages/Intake/Intake';
import { Insights } from './pages/Insights/Insights';
import { Transcripts } from './pages/Transcripts/Transcripts';
import { Roadmap } from './pages/Roadmap/Roadmap';
import { Targets } from './pages/Targets/Targets';
import { BulkBar } from './components/shell/BulkBar';
import { Dialogs } from './components/modals/Dialogs';
import { useT } from './lib/t';
import { syncFireflies } from './lib/intake/process';
import { cloudConfig, loadOrgLists, saveCloudConfig, saveOrgList, startCloud, useCloud } from './data/cloud';
import { orgSink } from './data/workspaces';
import { CloudError, NewPassword, NoAccess, SignIn } from './components/auth/SignIn';

function StorageBanner() {
  const t = useT();
  const s = useSyncExternalStore(subscribeStorage, getStorageState);
  if (!s.failed && !s.corrupt.length) return null;
  return (
    <div className="banner" role="alert">
      <span>{s.failed ? t('state.storage') : t('state.corrupt', { key: s.corrupt.join(', ') })}</span>
      <button className="tbx" onClick={dismissStorage}>{t('state.dismiss')}</button>
    </div>
  );
}

/** A short message: an edit that was refused, or a problem saving to the team. */
function Notice() {
  const notice = useUI(s => s.notice);
  if (!notice) return null;
  return <div className="banner" role="status"><span>{notice}</span><button className="tbx" onClick={() => useUI.getState().notify(null)}>OK</button></div>;
}

/**
 * Team mode start: sign-in state, then the company's people, workspaces and data, then live updates. The first owner's
 * workspaces are created from what this browser has; after that the list is the company's.
 */
async function bootCloud() {
  await startCloud({
    people: m => useData.getState().setMembers(m),
    error: msg => useUI.getState().notify(msg),
    activeWs: () => useWorkspaces.getState().activeId,
    apply: (kind, id, data) => useData.getState().applyRemote(kind, id, data),
    orgList: (kind, id, data) => useWorkspaces.setState(s => {
      const key = kind === 'workspace' ? 'workspaces' : 'companies';
      const list = s[key] as { id: string }[];
      const next = data === null ? list.filter(x => x.id !== id) : list.some(x => x.id === id) ? list.map(x => (x.id === id ? data : x)) : [...list, data];
      return { [key]: next } as Partial<typeof s>;
    }),
    signedIn: async (userId) => {
      useUI.getState().setMeId(userId);
      const org = await loadOrgLists(), ws = useWorkspaces.getState();
      const staff = ['owner', 'admin'].includes(useCloud.getState().profile?.role ?? '');
      if (!org.workspaces.length && staff) { await saveOrgList('company', ws.companies); await saveOrgList('workspace', ws.workspaces); }
      else if (org.workspaces.length) useWorkspaces.setState({ workspaces: org.workspaces as typeof ws.workspaces, companies: (org.companies.length ? org.companies : ws.companies) as typeof ws.companies });
      const list = useWorkspaces.getState().workspaces;
      if (!list.some(w => w.id === useWorkspaces.getState().activeId)) useWorkspaces.setState({ activeId: list[0]?.id ?? 'w1' });
      orgSink.save = (kind, items) => void saveOrgList(kind, items);
      await useData.getState().init(useWorkspaces.getState().activeId);
    },
  });
}

export default function App() {
  const t = useT();
  const { theme, sidebarCollapsed, drawerOpen, setDrawer, page, detailId, layout, activeViewId, dialog } = useUI();
  useEffect(() => applyTheme(theme), [theme]);
  const init = useData(s => s.init);
  const ready = useData(s => s.ready);
  const detailExists = useData(s => !!detailId && s.lines.some(l => l.id === detailId && !l.deletedAt));
  const activeWs = useWorkspaces(s => s.activeId);
  // local mode: load this browser's data. Team mode: sign in first; the cloud start loads the company's data.
  const cloud = useCloud(s => s.status);
  const recovery = useCloud(s => s.recovery);
  useEffect(() => { if (cloudConfig()) void bootCloud(); else void init(activeWs); }, [init]); // later switches go through useWorkspaces.switchTo
  // "Import new Fireflies calls automatically": check now and every 10 minutes while the dashboard is open. Reading them
  // follows the separate "read automatically" setting, so calls can arrive unread and be read by hand later.
  const autoImport = useData(s => s.intake.autoImport);
  useEffect(() => {
    if (!ready || !autoImport) return;
    let busy = false;
    const tick = () => { if (busy) return; busy = true; void syncFireflies().catch(() => { /* not connected or offline: try next time */ }).finally(() => { busy = false; }); };
    tick();
    const h = setInterval(tick, 10 * 60 * 1000);
    return () => clearInterval(h);
  }, [ready, autoImport]);
  const selectMode = useUI(s => s.selectMode);
  useEffect(() => {
    if (!selectMode) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !(document.activeElement instanceof HTMLInputElement || document.activeElement instanceof HTMLTextAreaElement)) useUI.getState().setSelectMode(false); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [selectMode]);
  // the mobile drawer closes when you go somewhere, and on Esc
  useEffect(() => { setDrawer(false); }, [page, detailId, layout, activeViewId, activeWs, dialog, setDrawer]);
  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setDrawer(false); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [drawerOpen, setDrawer]);

  if (recovery && cloud !== 'signedOut' && cloud !== 'off') return <NewPassword />;
  if (cloud === 'signedOut') return <SignIn />;
  if (cloud === 'noAccess') return <NoAccess />;
  if (cloud === 'error') return <CloudError error={useCloud.getState().error} onLocal={() => { saveCloudConfig(null); location.reload(); }} />;
  if (!ready || cloud === 'loading') return <div className="loading" role="status" aria-live="polite"><span className="spin" aria-hidden="true" />{t('state.loading')}</div>;
  return (
    <div className={'app' + (sidebarCollapsed ? ' sb-collapsed' : '')}>
      <a className="skip" href="#main">{t('a11y.skip')}</a>
      <Sidebar />
      {drawerOpen && <div className="side-scrim" onClick={() => setDrawer(false)} />}
      <div className="main">
        <Topbar />
        <StorageBanner />
        <Notice />
        {!(detailId && detailExists) && page !== 'targets' && page !== 'inbox' && <MonthBar />}
        <main className={'content' + (page === 'roadmap' && !(detailId && detailExists) ? ' wide' : '')} id="main" tabIndex={-1}>
          <ErrorBoundary resetKey={page + String(detailId) + layout}>
            {detailId && detailExists ? <DetailPage id={detailId} /> : page === 'inbox' ? <Inbox /> : page === 'targets' ? <Targets /> : page === 'intake' ? <Intake /> : page === 'insights' ? <Insights /> : page === 'transcripts' ? <Transcripts /> : <Roadmap />}
          </ErrorBoundary>
        </main>
      </div>
      <BulkBar />
      <ErrorBoundary resetKey={dialog}><Dialogs /></ErrorBoundary>
    </div>
  );
}
