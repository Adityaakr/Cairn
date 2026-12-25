type P = { className?: string };
const line = { fill: "none", stroke: "currentColor", strokeWidth: 1.5, strokeLinecap: "round", strokeLinejoin: "round" } as const;

/** The dashed plus that sits before every link. */
export const Cross = () => (
  <svg className="cross" viewBox="0 0 13 13" aria-hidden="true" fill="none">
    <path d="M6.5 0v13M0 6.5h13" />
  </svg>
);

export const Arrow = (p: P) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" {...line} {...p}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12.6 15.2 15.8 12l-3.2-3.2M8.2 12h7.6" />
  </svg>
);

export const Plus = (p: P) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" {...line} {...p}>
    <path d="M4 12h16M12 4v16" />
  </svg>
);

export const Down = (p: P) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" {...line} {...p}>
    <path d="m5 9 7 7 7-7" />
  </svg>
);

export const Send = (p: P) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" {...p}>
    <path fill="currentColor" d="M20.6 10.7 6.2 2.9a1.5 1.5 0 0 0-2.1 1.8L6.7 12l-2.6 7.3a1.5 1.5 0 0 0 2.1 1.8l14.4-7.8a1.5 1.5 0 0 0 0-2.6Z" />
  </svg>
);

export const Tick = (p: P) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" {...line} {...p}>
    <path d="m6 12.75 3.75 3.75L18.75 7.5" />
  </svg>
);

export const Cut = (p: P) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" {...line} {...p}>
    <path d="M18.75 5.25 5.25 18.75M18.75 18.75 5.25 5.25" />
  </svg>
);

export const Note = (p: P) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" {...line} {...p}>
    <path d="M12 15H9v-3l9-9 3 3Zm3.75-9.75 3 3M20.25 11.25v8.25a.75.75 0 0 1-.75.75h-15a.75.75 0 0 1-.75-.75v-15a.75.75 0 0 1 .75-.75h8.25" />
  </svg>
);

export const Page = (p: P) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" {...line} {...p}>
    <path d="M18.75 21H5.25a.75.75 0 0 1-.75-.75V3.75A.75.75 0 0 1 5.25 3h9l5.25 5.25v12a.75.75 0 0 1-.75.75ZM14.25 3v5.25h5.25" />
  </svg>
);
