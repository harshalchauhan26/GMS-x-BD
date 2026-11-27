import { useUI } from '../../store/ui';
import { NewTargetDialog } from './NewTargetDialog';
import { NewLineDialog, NewSegmentDialog, NewWorkspaceDialog, OutlineDialog } from './CreateDialogs';
import { TrashDialog } from './TrashDialog';
import { HelpDialog, SettingsDialog } from '../settings/Settings';

/** Renders whichever dialog the store says is open. Anything can open one with useUI().openDialog(key). */
export function Dialogs() {
  const dialog = useUI(s => s.dialog);
  const close = () => {
    const back = useUI.getState().returnFocus;
    useUI.getState().openDialog(null);
    if (back) requestAnimationFrame(() => { if (document.contains(back)) back.focus(); });
  };
  switch (dialog) {
    case 'deal': case 'action': return <NewLineDialog kind={dialog} onClose={close} />;
    case 'segment': return <NewSegmentDialog onClose={close} />;
    case 'target': return <NewTargetDialog onClose={close} />;
    case 'outline': case 'thoughts': return <OutlineDialog mode={dialog} onClose={close} />;
    case 'workspace': return <NewWorkspaceDialog onClose={close} />;
    case 'trash': return <TrashDialog onClose={close} />;
    case 'settings': return <SettingsDialog onClose={close} />;
    case 'help': return <HelpDialog onClose={close} />;
    default: return null;
  }
}
