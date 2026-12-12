export function Logo({ size = 30 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 512 512" aria-hidden className="shrink-0 drop-shadow-sm">
      <defs>
        <linearGradient id="orbit-logo" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#6e6ade" />
          <stop offset="1" stopColor="#3e3aa8" />
        </linearGradient>
      </defs>
      <rect width="512" height="512" rx="120" fill="url(#orbit-logo)" />
      <ellipse cx="256" cy="256" rx="170" ry="70" fill="none" stroke="#fff" strokeOpacity=".35" strokeWidth="22" transform="rotate(-28 256 256)" />
      <circle cx="256" cy="256" r="80" fill="#fff" />
      <circle cx="392" cy="176" r="32" fill="#c9c7ff" />
    </svg>
  );
}
