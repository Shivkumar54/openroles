import type { SVGProps } from "react";

const base = (size: number): SVGProps<SVGSVGElement> => ({
  width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor",
  strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true, focusable: false,
});

export const ArrowUpRight = ({ size = 16, w = 2.4 }: { size?: number; w?: number }) => (
  <svg {...base(size)} strokeWidth={w}><path d="M7 17L17 7" /><path d="M9 7h8v8" /></svg>
);
export const Search = ({ size = 18 }: { size?: number }) => (
  <svg {...base(size)} strokeWidth={2.4}><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
);
export const Sun = ({ size = 18 }: { size?: number }) => (
  <svg {...base(size)} strokeWidth={2}><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></svg>
);
export const Moon = ({ size = 18 }: { size?: number }) => (
  <svg {...base(size)} strokeWidth={2}><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" /></svg>
);
export const Check = ({ size = 16 }: { size?: number }) => (
  <svg {...base(size)} strokeWidth={2.2}><path d="M5 12l5 5L20 7" /></svg>
);
export const EyeOff = ({ size = 17 }: { size?: number }) => (
  <svg {...base(size)} strokeWidth={2}><path d="M3 3l18 18" /><path d="M10.6 5.1A9.8 9.8 0 0 1 12 5c5 0 9 4.5 10 7a13 13 0 0 1-3 4.2M6.5 6.6C4.3 8 2.7 10.1 2 12c1 2.5 5 7 10 7a9.6 9.6 0 0 0 4.7-1.2" /><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" /></svg>
);
export const Chevron = ({ size = 14 }: { size?: number }) => (
  <svg {...base(size)} strokeWidth={2}><path d="M6 9l6 6 6-6" /></svg>
);
export const Spinner = ({ size = 22 }: { size?: number }) => (
  <svg className="spin" width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <circle cx="12" cy="12" r="9" stroke="var(--border)" strokeWidth="3" />
    <path d="M21 12a9 9 0 0 0-9-9" stroke="var(--fg)" strokeWidth="3" strokeLinecap="round" />
  </svg>
);
