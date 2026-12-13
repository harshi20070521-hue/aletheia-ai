import React from 'react';

interface AletheiaBrandProps {
  size?: 'sm' | 'md' | 'lg';
  showTagline?: boolean;
  className?: string;
}

export const AletheiaMark: React.FC<{ className?: string }> = ({ className = 'w-9 h-9' }) => (
  <svg
    viewBox="0 0 64 64"
    fill="none"
    aria-hidden="true"
    className={className}
  >
    <defs>
      <linearGradient id="aletheiaGold" x1="18" y1="8" x2="48" y2="56" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#FFF4DF" />
        <stop offset="52%" stopColor="#F3D6A0" />
        <stop offset="100%" stopColor="#C9964E" />
      </linearGradient>
      <linearGradient id="aletheiaOrbit" x1="6" y1="42" x2="58" y2="24" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#9D65F5" stopOpacity="0.95" />
        <stop offset="55%" stopColor="#E4D2FF" stopOpacity="0.95" />
        <stop offset="100%" stopColor="#8B5CF6" stopOpacity="0.7" />
      </linearGradient>
    </defs>

    {/* Back orbital arc */}
    <path
      d="M11 39.5C9.5 34.5 18 27.5 32 24.5C46 21.5 55.5 23.8 55 29"
      stroke="url(#aletheiaOrbit)"
      strokeWidth="2.1"
      strokeLinecap="round"
      opacity="0.55"
    />

    {/* Classical Serif A */}
    <path
      d="M32 10L15.5 51.5H22.2L26.4 40.2H37.8L41.8 51.5H49L32 10ZM28.4 34.6L32.1 24.3L35.8 34.6H28.4Z"
      fill="url(#aletheiaGold)"
    />
    {/* Subtle serif footings */}
    <path d="M13.5 51.5H24.2M39.8 51.5H51" stroke="url(#aletheiaGold)" strokeWidth="2.2" strokeLinecap="round" />

    {/* Luminous 4-point discovery star inside A */}
    <path
      d="M32 25.5L33.4 30.1L38 31.5L33.4 32.9L32 37.5L30.6 32.9L26 31.5L30.6 30.1L32 25.5Z"
      fill="#FFF6E5"
    />

    {/* Front orbital ring sweeping across */}
    <path
      d="M55 29C54.5 34.8 44.5 41.2 30.5 44C17 46.8 11.8 43.2 11 39.5"
      stroke="url(#aletheiaOrbit)"
      strokeWidth="2.6"
      strokeLinecap="round"
    />
  </svg>
);

export const AletheiaBrand: React.FC<AletheiaBrandProps> = ({
  size = 'md',
  showTagline = false,
  className = '',
}) => {
  const iconClass =
    size === 'sm'
      ? 'w-7 h-7'
      : size === 'lg'
        ? 'w-10 h-10 sm:w-11 sm:h-11'
        : 'w-8 h-8 sm:w-9 sm:h-9';
  const wordmarkClass =
    size === 'sm'
      ? 'text-[21px] sm:text-[22px]'
      : size === 'lg'
        ? 'text-[30px] sm:text-[34px]'
        : 'text-[23px] sm:text-[27px]';

  return (
    <span className={`inline-flex items-center gap-2 sm:gap-2.5 select-none ${className}`}>
      <AletheiaMark className={`${iconClass} shrink-0 drop-shadow-[0_0_12px_rgba(139,92,246,0.4)]`} />
      <span className="flex flex-col leading-none">
        <span
          className={`font-wordmark ${wordmarkClass} font-semibold tracking-[-0.015em] text-[#FFF4DF]`}
        >
          Aletheia
        </span>
        {showTagline && (
          <span className="font-body text-[10.5px] sm:text-[11px] tracking-[0.12em] sm:tracking-[0.14em] uppercase text-[#C5B8D6] mt-0.5">
            Ask. Explore. Discover.
          </span>
        )}
      </span>
    </span>
  );
};
