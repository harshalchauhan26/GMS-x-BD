import { ReactNode } from 'react';

// Thin-stroke 1.5px line icons, 16px.
const I = (d: ReactNode) => (p: { size?: number }) => (
  <svg width={p.size ?? 16} height={p.size ?? 16} viewBox="0 0 16 16" fill="none" stroke="currentColor"
    strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>
);
export const Menu = I(<path d="M2.5 4.5h11M2.5 8h11M2.5 11.5h11" />);
export const Back = I(<path d="M10 3.5 5.5 8l4.5 4.5" />);
export const Plus = I(<path d="M8 3v10M3 8h10" />);
export const Caret = I(<path d="m4.5 6.5 3.5 3.5 3.5-3.5" />);
export const Chevron = I(<path d="m6 4 4 4-4 4" />);
export const Search = I(<><circle cx="7" cy="7" r="4.2" /><path d="m10.2 10.2 3.3 3.3" /></>);
export const Inbox = I(<path d="M2.5 9.5 4 3.5h8l1.5 6v3h-11zM2.5 9.5h3.2l.8 1.5h3l.8-1.5h3.2" />);
export const Target = I(<><circle cx="8" cy="8" r="5.5" /><circle cx="8" cy="8" r="2.5" /></>);
export const Bell = I(<path d="M4 11V7.5a4 4 0 0 1 8 0V11l1 1.5H3zM6.5 14h3" />);
export const Bookmark = I(<path d="M4.5 2.5h7v11L8 10.5l-3.5 3z" />);
export const Refresh = I(<path d="M13 8a5 5 0 1 1-1.6-3.7M13 2.5v3h-3" />);
export const Checklist = I(<path d="m2.5 4.5 1.2 1.2 2-2.2M2.5 10.5l1.2 1.2 2-2.2M8 5h5.5M8 11h5.5" />);
export const Folder = I(<path d="M2 4.5h4l1.5 1.5H14v6.5H2z" />);
export const Gear = I(<><circle cx="8" cy="8" r="2" /><path d="M8 2v1.5M8 12.5V14M2 8h1.5M12.5 8H14M3.8 3.8l1 1M11.2 11.2l1 1M12.2 3.8l-1 1M4.8 11.2l-1 1" /></>);
export const Trash = I(<path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 8.5h5.8l.6-8.5" />);
export const Layers = I(<path d="m8 2.5 5.5 3L8 8.5l-5.5-3zM2.5 8.5 8 11.5l5.5-3M2.5 11 8 14l5.5-3" />);
export const Key = I(<><circle cx="5.5" cy="10.5" r="2.5" /><path d="m7.3 8.7 5.2-5.2M10.5 5.5l1.5 1.5" /></>);
export const Out = I(<path d="M6.5 3H3.5v10h3M7 8h6.5M11 5.5 13.5 8 11 10.5" />);
export const Help = I(<><circle cx="8" cy="8" r="5.5" /><path d="M6.4 6.4a1.7 1.7 0 1 1 2.4 1.5c-.5.3-.8.6-.8 1.2M8 11.3v.2" /></>);
export const Chart = I(<path d="M2.5 13.5h11M4.5 11V8M8 11V4.5M11.5 11V6.5" />);
export const Funnel =I(<path d="M2.5 3.5h11L9.5 8.3v4.2l-3-1.5V8.3z" />);
export const Eye = I(<><path d="M1.5 8S4 3.8 8 3.8 14.5 8 14.5 8 12 12.2 8 12.2 1.5 8 1.5 8z" /><circle cx="8" cy="8" r="1.8" /></>);
export const Close = I(<path d="m4 4 8 8M12 4l-8 8" />);
export const Check = I(<path d="m3.5 8.5 3 3 6-6.5" />);

export const Chat = I(<path d="M2.5 3.5h11v7h-6l-3 2.5v-2.5h-2z" />);
export const Paperclip = I(<path d="m12.5 7.5-4.6 4.6a2.5 2.5 0 0 1-3.5-3.5l5-5a1.7 1.7 0 0 1 2.4 2.4l-5 5a.9.9 0 0 1-1.2-1.2L9.5 5.5" />);
export const LinkIc = I(<path d="M6.5 9.5a2.5 2.5 0 0 0 3.5 0l2-2a2.5 2.5 0 0 0-3.5-3.5l-.7.7M9.5 6.5a2.5 2.5 0 0 0-3.5 0l-2 2a2.5 2.5 0 0 0 3.5 3.5l.7-.7" />);
export const Diamond = I(<path d="M8 2.5 13 8l-5 5.5L3 8z" fill="currentColor" />);
export const ThreadMark = () => (
  <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true">
    <path d="M4.5 5.5h13M11 5.5v9.5c0 1.8-1 2.8-2.8 2.8" fill="none" stroke="var(--thread)" strokeWidth="3.2" strokeLinecap="round" />
  </svg>
);
