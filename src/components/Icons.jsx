// One stroke icon set (24px grid, 2px stroke) used across the app.
const base = (size, sw = 2) => ({
  width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
  strokeWidth: sw, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
});

export const IconBall    = ({ size = 20 }) => <svg {...base(size)}><circle cx="12" cy="12" r="9" /><path d="M12 7l4 3-1.5 5h-5L8 10z" /></svg>;
export const IconChart   = ({ size = 20 }) => <svg {...base(size)}><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></svg>;
export const IconLog     = ({ size = 20 }) => <svg {...base(size)}><rect x="5" y="3" width="14" height="18" rx="2" /><path d="M9 8h6M9 12h6M9 16h3" /></svg>;
export const IconPlus    = ({ size = 14 }) => <svg {...base(size, 2.5)}><path d="M12 5v14M5 12h14" /></svg>;
export const IconCheck   = ({ size = 14 }) => <svg {...base(size, 3)}><path d="M5 12l5 5L20 7" /></svg>;
export const IconX       = ({ size = 16 }) => <svg {...base(size, 2.4)}><path d="M6 6l12 12M18 6L6 18" /></svg>;
export const IconCopy    = ({ size = 18 }) => <svg {...base(size, 2.2)}><rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15V5a1 1 0 011-1h10" /></svg>;
export const IconShare   = ({ size = 20 }) => <svg {...base(size)}><path d="M12 15V3M7 8l5-5 5 5M5 13v6a2 2 0 002 2h10a2 2 0 002-2v-6" /></svg>;
export const IconRefresh = ({ size = 18 }) => <svg {...base(size)}><path d="M20 11a8 8 0 10-2.3 5.7M20 4v7h-7" /></svg>;
export const IconShield  = ({ size = 18 }) => <svg {...base(size)}><path d="M12 3l8 4v5c0 5-3.5 8-8 9-4.5-1-8-4-8-9V7z" /><path d="M9 12l2 2 4-4" /></svg>;
export const IconAlert   = ({ size = 18 }) => <svg {...base(size)}><circle cx="12" cy="12" r="9" /><path d="M12 8v5M12 16.5v.5" /></svg>;
export const IconChevron = ({ size = 16, up }) => <svg {...base(size, 2.2)} style={{ transform: up ? 'rotate(180deg)' : 'none', transition: 'transform 200ms var(--ease-out)' }}><path d="M6 9l6 6 6-6" /></svg>;
export const IconExternal= ({ size = 16 }) => <svg {...base(size)}><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 01-1 1H5a1 1 0 01-1-1V7a1 1 0 011-1h5" /></svg>;
export const IconCalendar= ({ size = 16 }) => <svg {...base(size)}><rect x="4" y="5" width="16" height="15" rx="2" /><path d="M4 10h16M9 3v4M15 3v4" /></svg>;
export const IconStar    = ({ size = 18, filled }) => <svg {...base(size)} fill={filled ? 'currentColor' : 'none'}><path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z" /></svg>;
export const IconSearch  = ({ size = 18 }) => <svg {...base(size)}><circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" /></svg>;
