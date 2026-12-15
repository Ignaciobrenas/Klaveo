// Fondo plano sin humo ni gradientes (estilo sobrio Bitwarden)
import React from "react";

export interface SmokeBackgroundProps {
  smokeColor?: string;
  className?: string;
}

export const SmokeBackground: React.FC<SmokeBackgroundProps> = () => null;

export interface AuthSmokeBackdropProps {
  theme?: "dark" | "light" | "system";
  fixed?: boolean;
  className?: string;
}

export const AuthSmokeBackdrop: React.FC<AuthSmokeBackdropProps> = () => null;
