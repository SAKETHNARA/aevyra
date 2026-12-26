import {useEffect, useRef, useState} from 'react';
import {Compass} from 'lucide-react';

interface DestinationMediaProps {
  imageUrl?: string;
  illustrationVariant?: 'hyderabad' | 'coorg' | 'udaipur' | 'rishikesh';
  alt: string;
  className?: string;
  priority?: boolean;
}

function ArchitecturalIllustration({
  variant,
}: {
  variant: 'hyderabad' | 'coorg' | 'udaipur' | 'rishikesh';
}) {
  if (variant === 'hyderabad') {
    return (
      <svg
        viewBox="0 0 400 300"
        className="w-full h-full object-cover"
        aria-hidden="true"
        preserveAspectRatio="xMidYMid slice"
      >
        <defs>
          <linearGradient id="hyd-sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#100D0E" />
            <stop offset="62%" stopColor="#263341" />
            <stop offset="100%" stopColor="#C0954F" />
          </linearGradient>
        </defs>
        <rect width="400" height="300" fill="url(#hyd-sky)" />
        <circle cx="305" cy="82" r="34" fill="#EDBF71" fillOpacity="0.24" />
        {/* Deccan granite ridge */}
        <path d="M0 220 Q95 165 185 205 T400 185 L400 300 L0 300 Z" fill="#1C242D" />
        {/* Stylized Charminar / Qutb Shahi arches & minarets */}
        <g fill="#100D0E">
          <rect x="135" y="135" width="14" height="105" rx="2" />
          <rect x="251" y="135" width="14" height="105" rx="2" />
          <path d="M132 135 Q142 115 152 135 Z" fill="#D5A555" />
          <path d="M248 135 Q258 115 268 135 Z" fill="#D5A555" />
          <rect x="149" y="165" width="102" height="75" />
          <path d="M174 240 V198 Q200 172 226 198 V240 Z" fill="#2C3947" />
          <path d="M165 165 Q200 142 235 165 Z" fill="#263341" />
        </g>
        {/* Hussain Sagar water ripple lines */}
        <path d="M0 262 H400" stroke="#D5A555" strokeOpacity="0.4" strokeWidth="1.5" />
        <path d="M40 278 H360" stroke="#E5E3E1" strokeOpacity="0.24" strokeWidth="1" />
      </svg>
    );
  }

  if (variant === 'coorg') {
    return (
      <svg
        viewBox="0 0 400 300"
        className="w-full h-full object-cover"
        aria-hidden="true"
        preserveAspectRatio="xMidYMid slice"
      >
        <defs>
          <linearGradient id="coorg-bg" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#263341" />
            <stop offset="65%" stopColor="#414652" />
            <stop offset="100%" stopColor="#D5A555" />
          </linearGradient>
        </defs>
        <rect width="400" height="300" fill="url(#coorg-bg)" />
        <path d="M0 165 Q110 110 215 155 T400 135 L400 300 L0 300 Z" fill="#2C3947" />
        <path d="M0 205 Q130 165 250 205 T400 190 L400 300 L0 300 Z" fill="#1B242F" />
        <path d="M0 245 Q150 215 280 248 T400 232 L400 300 L0 300 Z" fill="#100D0E" />
        <ellipse cx="200" cy="175" rx="180" ry="18" fill="#E5E3E1" fillOpacity="0.16" />
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 400 300"
      className="w-full h-full object-cover"
      aria-hidden="true"
      preserveAspectRatio="xMidYMid slice"
    >
      <defs>
        <linearGradient id="rishikesh-bg" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#100D0E" />
          <stop offset="58%" stopColor="#2C3947" />
          <stop offset="100%" stopColor="#EDBF71" />
        </linearGradient>
      </defs>
      <rect width="400" height="300" fill="url(#rishikesh-bg)" />
      <path d="M0 175 L95 105 L185 160 L290 92 L400 170 L400 300 L0 300 Z" fill="#100D0E" />
      <path d="M0 235 Q120 215 215 245 T400 230 L400 300 L0 300 Z" fill="#263341" />
      <path d="M40 262 Q160 250 340 268" stroke="#EDBF71" strokeOpacity="0.52" strokeWidth="2" fill="none" />
    </svg>
  );
}

export function DestinationMedia({
  imageUrl,
  illustrationVariant,
  alt,
  className = '',
  priority = false,
}: DestinationMediaProps) {
  const imgRef = useRef<HTMLImageElement>(null);
  const [hasError, setHasError] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    setHasError(false);
    const el = imgRef.current;
    if (el && el.complete && el.naturalWidth > 0) {
      setLoaded(true);
    } else {
      setLoaded(false);
    }
  }, [imageUrl]);

  if (imageUrl && !hasError) {
    return (
      <div className="relative w-full h-full overflow-hidden bg-[var(--surface)]">
        {!loaded && (
          <div
            className="absolute inset-0 aevyra-shimmer pointer-events-none"
            aria-hidden="true"
          />
        )}
        <img
          ref={imgRef}
          src={imageUrl}
          alt={alt}
          loading={priority ? 'eager' : 'lazy'}
          decoding="async"
          referrerPolicy="no-referrer"
          onLoad={() => setLoaded(true)}
          onError={() => setHasError(true)}
          className={`w-full h-full object-cover transition-opacity duration-300 ${
            loaded ? 'opacity-100' : 'opacity-0'
          } ${className}`}
        />
      </div>
    );
  }

  if (illustrationVariant) {
    return (
      <div className={`w-full h-full relative overflow-hidden ${className}`} role="img" aria-label={alt}>
        <ArchitecturalIllustration variant={illustrationVariant} />
      </div>
    );
  }

  return (
    <div
      className={`w-full h-full flex flex-col items-center justify-center gap-2 bg-[var(--surface)] text-[var(--text-muted)] p-4 text-center ${className}`}
      role="img"
      aria-label={alt}
    >
      <Compass className="w-7 h-7 opacity-60" aria-hidden="true" />
      <span className="text-xs font-medium">{alt}</span>
    </div>
  );
}
