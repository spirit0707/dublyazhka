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

/* Контурные иконки в духе lucide — для шапки, лобби и карточек. */
const L = ({ size = 16, children }: P & { children: React.ReactNode }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
);
export const ICopy = (p: P) => <L {...p}><rect x="9" y="9" width="13" height="13" rx="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" /></L>;
export const IUsers = (p: P) => <L {...p}><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" /></L>;
export const IEyeOff = (p: P) => <L {...p}><path d="M10.7 5.08A10.7 10.7 0 0 1 12 5c7 0 10 7 10 7a13.2 13.2 0 0 1-1.67 2.68M6.61 6.61A13.5 13.5 0 0 0 2 12s3 7 10 7a9.7 9.7 0 0 0 5.39-1.61M2 2l20 20M9.88 9.88a3 3 0 1 0 4.24 4.24" /></L>;
export const IFilm = (p: P) => <L {...p}><rect x="2" y="3" width="20" height="18" rx="2" /><path d="M7 3v18M17 3v18M2 8h5M2 16h5M17 8h5M17 16h5M2 12h20" /></L>;
export const IArrow = (p: P) => <L {...p}><path d="M5 12h14M12 5l7 7-7 7" /></L>;
export const IDownload = (p: P) => <L {...p}><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3" /></L>;
export const IFolder = (p: P) => <L {...p}><path d="M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.93a2 2 0 0 1-1.66-.9l-.82-1.2A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13c0 1.1.9 2 2 2z" /></L>;
export const ISave = (p: P) => <L {...p}><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" /><path d="M17 21v-8H7v8M7 3v5h8" /></L>;
export const IHeadset = (p: P) => <L {...p}><path d="M3 14h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a9 9 0 0 1 18 0v7a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3" /></L>;
export const IWave = (p: P) => <L {...p}><path d="M2 10v3M6 6v11M10 3v18M14 8v7M18 5v13M22 10v3" /></L>;
export const ISun = (p: P) => <L {...p}><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" /></L>;
export const IMoon = (p: P) => <L {...p}><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9z" /></L>;
export const IPlus = (p: P) => <L {...p}><path d="M12 5v14M5 12h14" /></L>;
export const IMinus = (p: P) => <L {...p}><path d="M5 12h14" /></L>;
export const ISpark = (p: P) => <L {...p}><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z" /><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z" /></L>;
