import {useId} from 'react';

interface AevyraLogoProps {
  className?: string;
  showWordmark?: boolean;
  size?: 'sm' | 'md' | 'lg';
}

export function AevyraLogo({
  className = '',
  showWordmark = true,
  size = 'md',
}: AevyraLogoProps) {
  const gradId = useId();

  const iconSizes = {
    sm: 'w-8 h-5',
    md: 'w-10 h-6',
    lg: 'w-12 h-7',
  };

  const textSizes = {
    sm: 'text-lg',
    md: 'text-xl',
    lg: 'text-3xl',
  };

  return (
    <span className={`inline-flex items-center gap-2.5 shrink-0 ${className}`}>
      <svg
        viewBox="0 0 72 38"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={`${iconSizes[size]} shrink-0`}
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={gradId} x1="8" y1="6" x2="64" y2="30" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="var(--primary-dark)" />
            <stop offset="50%" stopColor="var(--primary)" />
            <stop offset="100%" stopColor="var(--primary-light)" />
          </linearGradient>
        </defs>
        {/* Continuous Infinite Journey travel route in metallic gold */}
        <path
          d="M19.5 28.5C13.2 28.5 8 24.02 8 18.5C8 12.98 13.2 8.5 19.5 8.5C27.2 8.5 32.2 15.8 35.5 19C38.8 22.2 43.8 28.5 51.5 28.5C57.8 28.5 63 24.02 63 18.5C63 12.98 57.8 8.5 51.5 8.5C46.2 8.5 41.8 11.7 38.4 15.2"
          stroke={`url(#${gradId})`}
          strokeWidth="2.9"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {/* Lower-left crossing return arc */}
        <path
          d="M32.6 22C29.4 25.3 25.1 28.5 19.5 28.5"
          stroke={`url(#${gradId})`}
          strokeWidth="2.9"
          strokeLinecap="round"
        />
        {/* Subtle inner specular trail */}
        <path
          d="M19.5 24.2C15.9 24.2 13 21.65 13 18.5C13 15.35 15.9 12.8 19.5 12.8"
          stroke="var(--primary-light)"
          strokeWidth="1.35"
          strokeLinecap="round"
          strokeOpacity="0.65"
        />
        {/* Navigation arrow integrated into upper-right trajectory */}
        <path
          d="M47.8 4.4L56.2 8.8L48.6 14.4"
          stroke={`url(#${gradId})`}
          strokeWidth="2.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {/* Waypoint jewels */}
        <circle cx="19.5" cy="18.5" r="2.2" fill="var(--primary)" />
        <circle cx="51.5" cy="18.5" r="1.9" fill="var(--primary-dark)" />
      </svg>
      {showWordmark && (
        <span
          className={`font-display font-semibold tracking-wide whitespace-nowrap shrink-0 ${textSizes[size]}`}
        >
          Aevyra
        </span>
      )}
    </span>
  );
}
