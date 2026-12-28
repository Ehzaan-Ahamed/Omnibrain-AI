import React from 'react';
import { cn } from '@/lib/utils';

export const OmniLogo: React.FC<{ size?: number; showWordmark?: boolean; className?: string }> = ({
  size = 30,
  showWordmark = true,
  className,
}) => (
  <div className={cn('inline-flex items-center gap-2.5 select-none', className)}>
    <svg
      width={size}
      height={size}
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="shrink-0 drop-shadow-sm"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="omniBrandGrad" x1="0" y1="0" x2="36" y2="36" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#4F46E5" />
          <stop offset="52%" stopColor="#7C3AED" />
          <stop offset="100%" stopColor="#0EA5E9" />
        </linearGradient>
      </defs>
      <rect width="36" height="36" rx="10" fill="url(#omniBrandGrad)" />
      <circle cx="13" cy="14" r="3.4" fill="#FFFFFF" />
      <circle cx="23" cy="14" r="3.4" fill="#FFFFFF" fillOpacity="0.82" />
      <circle cx="18" cy="23.5" r="3.4" fill="#A5F3FC" />
      <path d="M13 14L23 14L18 23.5Z" stroke="#FFFFFF" strokeWidth="1.8" strokeOpacity="0.7" strokeLinejoin="round" />
    </svg>
    {showWordmark && (
      <div className="flex items-center gap-1.5 leading-none">
        <span className="font-display font-extrabold tracking-[-0.03em] text-ink text-[16px]">
          OmniBrain
        </span>
        <span className="text-[10px] font-bold uppercase tracking-wider text-white brand-gradient px-1.5 py-0.5 rounded-full">
          AI
        </span>
      </div>
    )}
  </div>
);
