/** SS – Sundials and Sticks: the sun, a stick in the ground and its shadow (simplified for small sizes). */
export function Logo({ size = 30 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 1024 1024" aria-hidden className="shrink-0 drop-shadow-sm">
      <defs>
        <linearGradient id="ss-logo-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FFE9B8" />
          <stop offset="1" stopColor="#FFD18A" />
        </linearGradient>
        <clipPath id="ss-logo-clip">
          <rect width="1024" height="1024" rx="230" />
        </clipPath>
      </defs>
      <g clipPath="url(#ss-logo-clip)">
        <rect width="1024" height="1024" fill="url(#ss-logo-sky)" />
        <circle cx="340" cy="360" r="160" fill="#F2622E" />
        <rect y="650" width="1024" height="374" fill="#3E7C8C" />
        <path d="M620,655 L1024,930 L1024,1024 L940,1024 L560,715 Z" fill="#244E5A" />
        <rect x="575" y="190" width="115" height="500" rx="30" fill="#5B3418" />
      </g>
    </svg>
  );
}
