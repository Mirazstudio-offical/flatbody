import React from 'react';

/**
 * Стандартные знаки приборной панели (в духе ISO 2575) для сенсорного управления.
 * Чистый SVG на currentColor, без эмодзи; форма знака несёт смысл, цвет лишь усиливает.
 */
interface IconProps {
  className?: string;
}

const base = {
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
};

const LAMP = 'M11 5.5C6.6 5.5 4 8.3 4 12s2.6 6.5 7 6.5z';

/** Фары выключены: только корпус фары, лучей нет. */
export const HeadlightOffIcon: React.FC<IconProps> = ({ className }) => (
  <svg {...base} className={className}>
    <path d={LAMP} />
  </svg>
);

/** Ближний свет: лучи расходятся вниз под углом. */
export const HeadlightLowIcon: React.FC<IconProps> = ({ className }) => (
  <svg {...base} className={className}>
    <path d={LAMP} />
    <path d="M14.5 8l6 2.4M14.5 12l6 2.4M14.5 16l6 2.4" />
  </svg>
);

/** Дальний свет: лучи идут горизонтально. */
export const HeadlightHighIcon: React.FC<IconProps> = ({ className }) => (
  <svg {...base} className={className}>
    <path d={LAMP} />
    <path d="M14.5 8h6.5M14.5 12h6.5M14.5 16h6.5" />
  </svg>
);

/** Стояночный тормоз: буква P в скобках. */
export const HandbrakeIcon: React.FC<IconProps> = ({ className }) => (
  <svg {...base} className={className}>
    <circle cx="12" cy="12" r="5.2" />
    <path d="M10.6 14.8V9.4h2a1.7 1.7 0 0 1 0 3.4h-2" />
    <path d="M4.6 8.2a8 8 0 0 0 0 7.6M19.4 8.2a8 8 0 0 1 0 7.6" />
  </svg>
);
