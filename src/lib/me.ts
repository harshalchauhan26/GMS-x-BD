import { useData } from '../data/store';
import { useUI } from '../store/ui';
import { permsFor } from './roles';

/** Current user. Real auth arrives with the backend; until then the sidebar can switch the signed-in member. */
export const getMeId = () => useUI.getState().meId;
export const useMeId = () => useUI(s => s.meId);
export const useMe = () => { const id = useMeId(); return useData(s => s.members.find(m => m.id === id)); };

export { permsFor, canSetRole, canRemove } from './roles';
export type { Role } from './roles';
export const usePerms = () => permsFor(useMe()?.role);
