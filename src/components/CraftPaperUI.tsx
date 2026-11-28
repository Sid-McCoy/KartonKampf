import React from 'react';

/**
 * Translucent serrated masking-tape strip pinning paper sheets and HUD tags.
 */
export const TapeStrip: React.FC<{
  className?: string;
  rotate?: number;
  tone?: 'cream' | 'yellow' | 'kraft';
}> = ({ className = '', rotate = -3, tone = 'cream' }) => {
  const fill =
    tone === 'yellow'
      ? 'rgba(234, 194, 88, 0.78)'
      : tone === 'kraft'
      ? 'rgba(198, 156, 102, 0.76)'
      : 'rgba(241, 228, 191, 0.8)';

  return (
    <svg
      viewBox="0 0 110 26"
      aria-hidden="true"
      className={`pointer-events-none select-none ${className}`}
      style={{ transform: `rotate(${rotate}deg)` }}
    >
      <polygon
        points="4,2 106,1 109,6 105,11 109,16 105,21 107,25 3,24 1,19 5,14 1,9 5,5"
        fill={fill}
        stroke="rgba(78, 59, 38, 0.28)"
        strokeWidth="1"
      />
      <line
        x1="12"
        y1="8"
        x2="96"
        y2="8"
        stroke="rgba(255, 252, 240, 0.45)"
        strokeWidth="1.2"
      />
      <line
        x1="16"
        y1="17"
        x2="88"
        y2="17"
        stroke="rgba(120, 92, 54, 0.14)"
        strokeWidth="1"
      />
    </svg>
  );
};

/**
 * Realistic organic dried coffee-ring stain with subtle drip speckles.
 * Kept low-opacity in paper margins so text readability stays 100% crisp.
 */
export const CoffeeStain: React.FC<{
  className?: string;
  size?: number;
  rotate?: number;
  opacity?: number;
}> = ({ className = '', size = 128, rotate = 14, opacity = 0.22 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 140 140"
    aria-hidden="true"
    className={`pointer-events-none select-none ${className}`}
    style={{ transform: `rotate(${rotate}deg)`, opacity }}
  >
    {/* Soft inner coffee wash */}
    <ellipse cx="70" cy="70" rx="50" ry="48" fill="#8A5A2B" fillOpacity="0.14" />
    {/* Irregular double dried rim */}
    <path
      d="M70,18 C101,17 123,41 121,72 C119,102 95,123 66,121 C38,119 18,96 20,67 C22,38 42,19 70,18 Z"
      fill="none"
      stroke="#6B3F19"
      strokeWidth="4.6"
      strokeOpacity="0.58"
    />
    <path
      d="M71,22 C98,21 118,43 116,71 C114,98 92,117 67,116 C42,115 24,94 25,68 C26,42 45,23 71,22 Z"
      fill="none"
      stroke="#4E2B0E"
      strokeWidth="1.8"
      strokeOpacity="0.55"
      strokeDasharray="18 5 34 4 22 6"
    />
    {/* Darker pooled arc on one side of the mug ring */}
    <path
      d="M112,44 C121,58 122,78 112,96 C105,108 93,116 80,119"
      fill="none"
      stroke="#4A270B"
      strokeWidth="5.2"
      strokeLinecap="round"
      strokeOpacity="0.45"
    />
    {/* Tiny dried coffee droplets */}
    <circle cx="127" cy="30" r="3.4" fill="#6B3F19" fillOpacity="0.55" />
    <circle cx="132" cy="40" r="1.7" fill="#6B3F19" fillOpacity="0.48" />
    <circle cx="24" cy="116" r="2.6" fill="#6B3F19" fillOpacity="0.42" />
    <circle cx="16" cy="109" r="1.4" fill="#6B3F19" fillOpacity="0.38" />
  </svg>
);

/**
 * Subtle fountain-pen ink blot / graphite corner smudge for authentic handmade charm.
 */
export const InkSmudge: React.FC<{
  className?: string;
  opacity?: number;
}> = ({ className = '', opacity = 0.14 }) => (
  <svg
    width="72"
    height="38"
    viewBox="0 0 72 38"
    aria-hidden="true"
    className={`pointer-events-none select-none ${className}`}
    style={{ opacity }}
  >
    <ellipse cx="28" cy="19" rx="18" ry="8" fill="#2B2118" transform="rotate(-8 28 19)" />
    <ellipse cx="46" cy="21" rx="11" ry="4.5" fill="#2B2118" fillOpacity="0.6" transform="rotate(6 46 21)" />
    <circle cx="11" cy="14" r="2.1" fill="#2B2118" fillOpacity="0.7" />
    <circle cx="61" cy="17" r="1.6" fill="#2B2118" fillOpacity="0.55" />
    <circle cx="56" cy="28" r="1.1" fill="#2B2118" fillOpacity="0.45" />
  </svg>
);

/**
 * Metallic bent-wire SVG paperclip clipping index cards onto main paper sheets.
 */
export const Paperclip: React.FC<{
  className?: string;
  rotate?: number;
}> = ({ className = '', rotate = -8 }) => (
  <svg
    width="26"
    height="54"
    viewBox="0 0 26 54"
    aria-hidden="true"
    className={`pointer-events-none select-none drop-shadow-[1px_2px_1px_rgba(0,0,0,0.28)] ${className}`}
    style={{ transform: `rotate(${rotate}deg)` }}
  >
    {/* Wire shadow */}
    <path
      d="M9,14 L9,42 C9,47.5 17,47.5 17,42 L17,11 C17,4.5 6.5,4.5 6.5,11 L6.5,38 C6.5,41.5 13,41.5 13,38 L13,16"
      fill="none"
      stroke="#3D3832"
      strokeWidth="3.2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    {/* Metallic steel highlight */}
    <path
      d="M9,14 L9,42 C9,47.5 17,47.5 17,42 L17,11 C17,4.5 6.5,4.5 6.5,11 L6.5,38 C6.5,41.5 13,41.5 13,38 L13,16"
      fill="none"
      stroke="#C4BCB0"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

/**
 * Hand-pressed ink rubber stamp for mission outcomes, records, pause, and snap feedback.
 */
export const RubberStamp: React.FC<{
  label: string;
  tone?: 'red' | 'green' | 'ink' | 'amber';
  rotate?: number;
  size?: 'sm' | 'md';
  className?: string;
}> = ({ label, tone = 'red', rotate = -6, size = 'md', className = '' }) => {
  const color =
    tone === 'green'
      ? '#1F6B4E'
      : tone === 'amber'
      ? '#9A5B0A'
      : tone === 'ink'
      ? '#2B2118'
      : '#B32622';

  const pad = size === 'sm' ? 'px-2.5 py-0.5 text-sm' : 'px-3.5 py-1 text-lg';

  return (
    <span
      className={`inline-block font-display font-bold tracking-wider uppercase leading-none whitespace-nowrap select-none ${pad} ${className}`}
      style={{
        color,
        border: `2.5px solid ${color}`,
        borderRadius: '3px',
        transform: `rotate(${rotate}deg)`,
        boxShadow: `inset 0 0 0 1px ${color}40`,
        opacity: 0.9,
      }}
    >
      {label}
    </span>
  );
};

/**
 * Hand-drawn fountain-pen squiggle underline beneath major sheet titles.
 */
export const HandUnderline: React.FC<{
  className?: string;
  color?: string;
}> = ({ className = 'w-44 h-3', color = '#B82924' }) => (
  <svg
    viewBox="0 0 200 12"
    preserveAspectRatio="none"
    aria-hidden="true"
    className={`pointer-events-none select-none ${className}`}
  >
    <path
      d="M2,8 C45,3 95,10 148,5 C168,3.5 186,6.5 198,4.5"
      fill="none"
      stroke={color}
      strokeWidth="3"
      strokeLinecap="round"
      strokeOpacity="0.82"
    />
  </svg>
);
