'use client';

import React from 'react';

export function BrandLogo({
  size = 44,
  className = '',
}: {
  size?: number;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 120 120"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-label="Delivery Management Logo"
    >
      <defs>
        <radialGradient id="tbBg" cx="50%" cy="38%" r="65%">
          <stop offset="0%" stopColor="#143A8F" />
          <stop offset="65%" stopColor="#07183E" />
          <stop offset="100%" stopColor="#030A1C" />
        </radialGradient>
        <linearGradient id="tbChrome" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="45%" stopColor="#CBD5E1" />
          <stop offset="70%" stopColor="#64748B" />
          <stop offset="100%" stopColor="#F8FAFC" />
        </linearGradient>
        <linearGradient id="tbOrbit" x1="0%" y1="100%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#EA580C" />
          <stop offset="45%" stopColor="#FBBF24" />
          <stop offset="80%" stopColor="#38BDF8" />
          <stop offset="100%" stopColor="#00D4FF" />
        </linearGradient>
      </defs>
      <circle
        cx="60"
        cy="60"
        r="55"
        fill="url(#tbBg)"
        stroke="rgba(56, 189, 248, 0.45)"
        strokeWidth="2.5"
      />
      {/* Orbital gold/cyan swoosh ring */}
      <ellipse
        cx="60"
        cy="64"
        rx="47"
        ry="19"
        transform="rotate(-22 60 64)"
        stroke="url(#tbOrbit)"
        strokeWidth="5.5"
        strokeLinecap="round"
        fill="none"
      />
      {/* Stylized metallic TB monogram */}
      <path
        d="M25 36H64L60 47H48L39 84H27L36 47H22L25 36Z"
        fill="url(#tbChrome)"
      />
      <path
        d="M59 36H83C92.5 36 98 41 96 49.5C94.8 54.5 91.2 57.8 86 59C91.5 60.5 94.5 64.5 93 71C90.8 80 83.2 84 72 84H49L59 36ZM68.5 55.5H77.5C81.8 55.5 84.5 53.5 85.2 50.2C85.9 47 83.8 45.2 79.5 45.2H71L68.5 55.5ZM64 74.5H73.5C78.4 74.5 81.4 72.5 82.2 68.8C83 65.2 80.6 63.5 75.5 63.5H66.5L64 74.5Z"
        fill="url(#tbChrome)"
      />
    </svg>
  );
}

export function ParcelBoxIcon({ size = 42 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <path d="M32 6L56 18.5V45.5L32 58L8 45.5V18.5L32 6Z" fill="#D99B52" />
      <path d="M32 6L56 18.5L32 31L8 18.5L32 6Z" fill="#F0BE7A" />
      <path d="M32 31L56 18.5V45.5L32 58V31Z" fill="#B87A35" />
      <path d="M22 11.2L46 23.7L40 26.8L16 14.3L22 11.2Z" fill="#FDE68A" opacity="0.8" />
      <rect
        x="37"
        y="31"
        width="14"
        height="10"
        rx="1.5"
        transform="skewY(-26)"
        fill="#0A1A3F"
        opacity="0.85"
      />
    </svg>
  );
}
