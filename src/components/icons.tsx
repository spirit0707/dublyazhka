type P = { size?: number };
const S = ({ size = 22, children, vb = '0 0 24 24' }: P & { children: React.ReactNode; vb?: string }) => (
  <svg width={size} height={size} viewBox={vb} fill="currentColor" aria-hidden="true">{children}</svg>
);

export const IPlay = (p: P) => <S {...p}><path d="M7 4.5v15a1 1 0 0 0 1.5.86l12.4-7.5a1 1 0 0 0 0-1.72L8.5 3.64A1 1 0 0 0 7 4.5z" /></S>;
export const IPause = (p: P) => <S {...p}><rect x="6" y="4" width="4.5" height="16" rx="1.2" /><rect x="13.5" y="4" width="4.5" height="16" rx="1.2" /></S>;
export const IBack = (p: P) => <S {...p}><path d="M12 5V2L7 6l5 4V7a6 6 0 1 1-6 6H4a8 8 0 1 0 8-8z" /></S>;
export const IFwd = (p: P) => <S {...p}><path d="M12 5V2l5 4-5 4V7a6 6 0 1 0 6 6h2a8 8 0 1 1-8-8z" /></S>;
export const IVol = ({ level = 1, ...p }: P & { level?: number }) => (
  <S {...p}>
    <path d="M4 9h4l5-4v14l-5-4H4z" />
    {level > 0 && <path d="M16 8.5a5 5 0 0 1 0 7" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" />}
    {level > 0.5 && <path d="M18.5 6a8.5 8.5 0 0 1 0 12" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" />}
    {level === 0 && <path d="M16 9l5 6M21 9l-5 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />}
  </S>
);
export const IFull = ({ on, ...p }: P & { on?: boolean }) => (
  <S {...p}>
    {on
      ? <path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" stroke="currentColor" strokeWidth="2.2" fill="none" />
      : <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" stroke="currentColor" strokeWidth="2.2" fill="none" />}
  </S>
);
export const IKeys = (p: P) => <S {...p}><rect x="2.5" y="6" width="19" height="12" rx="2.5" fill="none" stroke="currentColor" strokeWidth="2" /><path d="M6 10h1.5M10 10h1.5M14 10h1.5M18 10h.5M7 14h10" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></S>;
export const IMic = ({ off, ...p }: P & { off?: boolean }) => (
  <S {...p}>
    <rect x="9" y="3" width="6" height="11" rx="3" />
    <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" />
    {off && <path d="M4 3l16 18" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />}
  </S>
);
export const IHead = ({ off, ...p }: P & { off?: boolean }) => (
  <S {...p}>
    <path d="M4 15v-3a8 8 0 0 1 16 0v3" stroke="currentColor" strokeWidth="2" fill="none" />
    <rect x="3" y="14" width="5" height="7" rx="2" /><rect x="16" y="14" width="5" height="7" rx="2" />
    {off && <path d="M4 3l16 18" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />}
  </S>
);
export const IGear = (p: P) => <S {...p}><path d="M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7zm8.4 5-1.6-.9a6.9 6.9 0 0 0 0-1.2l1.6-.9a.6.6 0 0 0 .2-.8l-1.6-2.8a.6.6 0 0 0-.8-.2l-1.6.9a7 7 0 0 0-1-.6V5a.6.6 0 0 0-.6-.6h-3.2a.6.6 0 0 0-.6.6v1.9a7 7 0 0 0-1 .6l-1.6-.9a.6.6 0 0 0-.8.2L4.6 9.6a.6.6 0 0 0 .2.8l1.6.9a6.9 6.9 0 0 0 0 1.2l-1.6.9a.6.6 0 0 0-.2.8l1.6 2.8a.6.6 0 0 0 .8.2l1.6-.9a7 7 0 0 0 1 .6V19a.6.6 0 0 0 .6.6h3.2a.6.6 0 0 0 .6-.6v-1.9a7 7 0 0 0 1-.6l1.6.9a.6.6 0 0 0 .8-.2l1.6-2.8a.6.6 0 0 0-.2-.8z" /></S>;
export const ISpeaker = ({ off, ...p }: P & { off?: boolean }) => <IVol level={off ? 0 : 1} {...p} />;
export const ILoop = (p: P) => <S {...p}><path d="M7 7h10a3 3 0 0 1 3 3v1M17 17H7a3 3 0 0 1-3-3v-1" stroke="currentColor" strokeWidth="2.2" fill="none" strokeLinecap="round" /><path d="M15 4l3 3-3 3M9 20l-3-3 3-3" stroke="currentColor" strokeWidth="2.2" fill="none" strokeLinecap="round" strokeLinejoin="round" /></S>;
export const IClose = (p: P) => <S {...p}><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" /></S>;
