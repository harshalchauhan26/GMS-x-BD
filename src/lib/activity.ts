import { useMemo } from 'react';
import { useData } from '../data/store';
import type { ActivityEvent } from '../data/types';
import { useUI } from '../store/ui';
import { useMeId } from './me';

/** Notifications for a user are derived from activity: assigned to them, or mentioned in a comment. */
export const isNotificationFor = (e: ActivityEvent, me: string) =>
  e.actorId !== me && ((e.kind === 'comment' && !!e.mentions?.includes(me)) || (e.kind === 'changed' && e.to === me));

export function useNotifications() {
  const activity = useData(s => s.activity);
  const me = useMeId();
  return useMemo(() => activity.filter(e => isNotificationFor(e, me)).sort((a, b) => b.at.localeCompare(a.at)), [activity, me]);
}

export function useUnreadCount() {
  const list = useNotifications();
  const read = useUI(s => s.notifRead);
  return list.filter(e => !read[e.id]).length;
}
