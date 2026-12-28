interface PokeballIconProps {
  size?: number;
  className?: string;
}

export function PokeballIcon({ size = 40, className = '' }: PokeballIconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="pcc-top-red" x1="12" y1="6" x2="52" y2="34" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#ef4444" />
          <stop offset="55%" stopColor="#dc2626" />
          <stop offset="100%" stopColor="#991b1b" />
        </linearGradient>
        <linearGradient id="pcc-bot-white" x1="16" y1="32" x2="48" y2="60" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="70%" stopColor="#e4e4e7" />
          <stop offset="100%" stopColor="#a1a1aa" />
        </linearGradient>
        <clipPath id="pcc-ball-clip">
          <circle cx="32" cy="32" r="27" />
        </clipPath>
      </defs>

      {/* Outer black ring */}
      <circle cx="32" cy="32" r="29" fill="#09090b" stroke="#27272a" strokeWidth="1.5" />

      <g clipPath="url(#pcc-ball-clip)">
        {/* Upper crimson hemisphere */}
        <rect x="0" y="0" width="64" height="32" fill="url(#pcc-top-red)" />
        {/* Lower crisp white hemisphere */}
        <rect x="0" y="32" width="64" height="32" fill="url(#pcc-bot-white)" />
        {/* Glossy arc reflection on red dome */}
        <path
          d="M14 23C16.5 13.5 24 8.5 34 8.5"
          stroke="rgba(255,255,255,0.42)"
          strokeWidth="3.2"
          strokeLinecap="round"
        />
        {/* Crisp center band */}
        <rect x="0" y="28.2" width="64" height="7.6" fill="#09090b" />
      </g>

      {/* Outer contour border */}
      <circle cx="32" cy="32" r="27" stroke="#09090b" strokeWidth="3.2" />

      {/* Center button housing */}
      <circle cx="32" cy="32" r="10.2" fill="#09090b" />
      <circle cx="32" cy="32" r="6.8" fill="#fafafa" />
      <circle cx="32" cy="32" r="4.1" fill="none" stroke="#d4d4d8" strokeWidth="1.2" />
      {/* Subtle center red pinpoint reflection */}
      <circle cx="30.2" cy="30.2" r="1.3" fill="#ffffff" />
    </svg>
  );
}

interface BrandHeaderProps {
  onClick?: () => void;
  size?: 'md' | 'sm';
}

export function BrandHeader({ onClick, size = 'md' }: BrandHeaderProps) {
  const iconSize = size === 'md' ? 42 : 30;
  const textClass =
    size === 'md'
      ? 'text-[17px] font-semibold tracking-tight text-white'
      : 'text-[15px] font-semibold tracking-tight text-white';

  const content = (
    <>
      <PokeballIcon size={iconSize} className="shrink-0 drop-shadow-[0_0_18px_rgba(220,38,38,0.28)]" />
      <span className={`${textClass} whitespace-nowrap`}>
        PokemonCC<span className="text-red-500">.xyz</span>
      </span>
    </>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className="inline-flex cursor-pointer items-center gap-3 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500/70 focus-visible:ring-offset-2 focus-visible:ring-offset-[#070709]"
      >
        {content}
      </button>
    );
  }

  return <div className="inline-flex items-center gap-3">{content}</div>;
}
