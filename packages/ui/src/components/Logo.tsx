// Componente de logotipo vectorial oficial de Klaveo
import React from "react";
import { cn } from "../utils.js";

export interface KlaveoLogoProps {
  size?: number;
  className?: string;
  showWordmark?: boolean;
  wordmarkClassName?: string;
}

export const KlaveoLogo: React.FC<KlaveoLogoProps> = ({
  size = 28,
  className,
  showWordmark = false,
  wordmarkClassName,
}) => {
  const uid = React.useId().replace(/:/g, "");
  return (
    <span className={cn("inline-flex items-center gap-2.5 select-none", className)}>
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 252 270"
        width={size}
        height={Math.round((size * 270) / 252)}
        fill="none"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={`${uid}-bright`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#FFE633" />
            <stop offset="100%" stopColor="#FFD400" />
          </linearGradient>
          <linearGradient id={`${uid}-mid`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#FFD90F" />
            <stop offset="100%" stopColor="#F2C200" />
          </linearGradient>
          <linearGradient id={`${uid}-shade`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#E8BA00" />
            <stop offset="100%" stopColor="#D4A300" />
          </linearGradient>
          <linearGradient id={`${uid}-dark`} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#333333" />
            <stop offset="100%" stopColor="#222222" />
          </linearGradient>
        </defs>
        <polygon points="40,62 94,20 67,78" fill={`url(#${uid}-shade)`} />
        <polygon points="40,62 67,78 67,162.5 40,210" fill={`url(#${uid}-mid)`} />
        <polygon points="94,20 94,115 67,162.5 67,78" fill={`url(#${uid}-dark)`} />
        <polygon points="40,210 70,190 94,250" fill={`url(#${uid}-shade)`} />
        <polygon points="70,190 94,174 94,250" fill={`url(#${uid}-dark)`} />
        <polygon points="40,210 148,20 148,76 112,162" fill={`url(#${uid}-bright)`} />
        <polygon points="148,20 212,20 148,76" fill={`url(#${uid}-mid)`} />
        <polygon points="212,20 142,136 148,76" fill={`url(#${uid}-shade)`} />
        <polygon points="148,76 142,136 112,162" fill={`url(#${uid}-mid)`} />
        <polygon points="94,174 112,162 170,204 154,250" fill={`url(#${uid}-dark)`} />
        <polygon points="112,162 142,136 212,250 170,204" fill={`url(#${uid}-mid)`} />
        <polygon points="170,204 212,250 154,250" fill={`url(#${uid}-shade)`} />
      </svg>
      {showWordmark && (
        <span
          className={cn(
            "text-[18px] font-semibold tracking-tight text-text",
            wordmarkClassName,
          )}
        >
          Klaveo
        </span>
      )}
    </span>
  );
};
