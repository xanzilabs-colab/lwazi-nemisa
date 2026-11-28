import type { SVGProps } from "react";

/* Icons copied 1:1 from the Lwazi HTML design (the `I` object), so shapes,
   stroke widths and fills match. Sizes are the HTML's defaults; CSS may override. */
type IconProps = Omit<SVGProps<SVGSVGElement>, "width" | "height"> & { size?: number };

const base = (size: number) => ({ width: size, height: size, viewBox: "0 0 24 24", "aria-hidden": true as const });

export const ShieldIcon = ({ size = 22, ...p }: IconProps) => (
  <svg {...base(size)} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" {...p}>
    <path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11" /><circle cx="12" cy="11" r="3" />
  </svg>
);
export const CheckCircleIcon = ({ size = 17, ...p }: IconProps) => (
  <svg {...base(size)} fill="none" stroke="#fff" strokeWidth={3} strokeLinecap="round" {...p}>
    <circle cx="12" cy="12" r="10" fill="#18a058" stroke="none" /><path d="m7 12 3.5 3.5L17 9" />
  </svg>
);
export const CamIcon = ({ size = 20, ...p }: IconProps) => (
  <svg {...base(size)} fill="none" stroke="#0e2a5c" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" {...p}>
    <path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.5" />
  </svg>
);
export const ClockIcon = ({ size = 16, ...p }: IconProps) => (
  <svg {...base(size)} fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" {...p}>
    <circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" />
  </svg>
);
export const PinIcon = ({ size = 15, ...p }: IconProps) => (
  <svg {...base(size)} fill="#0e2a5c" {...p}>
    <path d="M12 22s7-6.5 7-12a7 7 0 0 0-14 0c0 5.500 7 12 7 12zm0-9a3 3 0 1 1 0-6 3 3 0 0 1 0 6z" />
  </svg>
);
export const BagIcon = ({ size = 15, ...p }: IconProps) => (
  <svg {...base(size)} fill="none" stroke="currentColor" strokeWidth={2} {...p}>
    <rect x="3" y="7" width="18" height="13" rx="2" /><path d="M9 7V4h6v3" />
  </svg>
);
export const DoorIcon = ({ size = 18, ...p }: IconProps) => (
  <svg {...base(size)} fill="none" stroke="currentColor" strokeWidth={2} {...p}>
    <path d="M6 3h10v18H6z" /><path d="M16 5l3 1v14l-3 1" /><circle cx="13" cy="12" r=".8" fill="currentColor" />
  </svg>
);
export const SaveIcon = ({ size = 18, ...p }: IconProps) => (
  <svg {...base(size)} fill="none" stroke="currentColor" strokeWidth={2} strokeLinejoin="round" {...p}>
    <path d="M6 3h12v18l-6-4-6 4z" />
  </svg>
);
export const ShareIcon = ({ size = 18, ...p }: IconProps) => (
  <svg {...base(size)} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" {...p}>
    <path d="M4 12v7h16v-7M12 15V3M7 8l5-5 5 5" />
  </svg>
);
export const SpeakerIcon = ({ size = 18, ...p }: IconProps) => (
  <svg {...base(size)} fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" {...p}>
    <path d="M4 9v6h4l5 4V5L8 9z" /><path d="M16.5 8.5a5 5 0 0 1 0 7" />
  </svg>
);
export const DownIcon = ({ size = 14, className = "dn", ...p }: IconProps) => (
  <svg {...base(size)} className={className} fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" {...p}>
    <path d="m6 9 6 6 6-6" />
  </svg>
);
export const ChevIcon = ({ size = 20, ...p }: IconProps) => (
  <svg {...base(size)} fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" {...p}>
    <path d="m9 6 6 6-6 6" />
  </svg>
);
export const BarsIcon = ({ size = 22, ...p }: IconProps) => (
  <svg {...base(size)} fill="#0e2a5c" {...p}>
    <rect x="3" y="14" width="4" height="7" rx="1" /><rect x="10" y="9" width="4" height="12" rx="1" /><rect x="17" y="4" width="4" height="17" rx="1" />
  </svg>
);
export const HomeIcon = ({ size = 26, ...p }: IconProps) => (
  <svg {...base(size)} fill="currentColor" {...p}><path d="M12 3 2 12h3v9h5v-6h4v6h5v-9h3z" /></svg>
);
export const ListIcon = ({ size = 26, ...p }: IconProps) => (
  <svg {...base(size)} fill="none" stroke="currentColor" strokeWidth={2} {...p}>
    <rect x="5" y="3" width="14" height="18" rx="2" /><path d="M9 8h6M9 12h6M9 16h4" />
  </svg>
);
export const MeIcon = ({ size = 26, ...p }: IconProps) => (
  <svg {...base(size)} fill="currentColor" {...p}>
    <circle cx="12" cy="8" r="4.500" /><path d="M4 21c0-4.500 3.500-7 8-7s8 2.500 8 7z" />
  </svg>
);