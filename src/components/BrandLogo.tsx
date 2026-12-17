import React from "react";

interface BrandLogoProps {
  className?: string;
}

/**
 * Frameless, optically centered Blueprint "IA" stacked-layers brand mark.
 */
export function BrandLogo({ className = "h-9 w-9" }: BrandLogoProps) {
  return (
    <svg
      viewBox="0 0 512 512"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={`shrink-0 rounded-[6px] shadow-blueprint-sm ${className}`}
    >
      <rect width="512" height="512" fill="#1B4DFF" />
      <path
        d="M32 0V512M64 0V512M96 0V512M128 0V512M160 0V512M192 0V512M224 0V512M256 0V512M288 0V512M320 0V512M352 0V512M384 0V512M416 0V512M448 0V512M480 0V512M0 32H512M0 64H512M0 96H512M0 128H512M0 160H512M0 192H512M0 224H512M0 256H512M0 288H512M0 320H512M0 352H512M0 384H512M0 416H512M0 448H512M0 480H512"
        stroke="#FFFFFF"
        strokeOpacity="0.12"
        strokeWidth="1.5"
      />
      <line
        x1="144"
        y1="166"
        x2="144"
        y2="238"
        stroke="#FFFFFF"
        strokeOpacity="0.4"
        strokeWidth="5"
        strokeDasharray="7 7"
        strokeLinecap="round"
      />
      <line
        x1="368"
        y1="166"
        x2="368"
        y2="238"
        stroke="#FFFFFF"
        strokeOpacity="0.4"
        strokeWidth="5"
        strokeDasharray="7 7"
        strokeLinecap="round"
      />
      <path
        d="M256 180L414 238L256 296L98 238Z"
        fill="#FFFFFF"
        fillOpacity="0.14"
        stroke="#FFFFFF"
        strokeWidth="12"
        strokeLinejoin="round"
      />
      <path
        d="M256 134L414 192L256 250L98 192Z"
        fill="#FFFFFF"
        fillOpacity="0.42"
        stroke="#FFFFFF"
        strokeWidth="12"
        strokeLinejoin="round"
      />
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M256 82L420 146L256 210L92 146ZM256 121L192 146L256 171L320 146Z"
        fill="#FFFFFF"
      />
      <path
        d="M176 324H236V341H216.5V393H236V410H176V393H195.5V341H176Z"
        fill="#FFFFFF"
      />
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M281 324H307L336 410H314.5L308 389H280L273.5 410H252ZM294 348L285.5 373H302.5Z"
        fill="#FFFFFF"
      />
    </svg>
  );
}
