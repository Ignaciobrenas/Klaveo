// Biblioteca de iconos SVG animados con Framer Motion estilo 21st.dev (micro-interacciones al pasar el cursor)
import React, { useState } from "react";
import { motion } from "framer-motion";
import { cn } from "../utils.js";

export interface AnimatedIconProps {
  className?: string;
  strokeWidth?: number;
  /** Permite disparar la animacion desde un boton contenedor (por ejemplo, al hacer hover en toda la fila). */
  animate?: boolean;
}

function useHoverTrigger(externalAnimate?: boolean) {
  const [hovered, setHovered] = useState(false);
  return {
    active: Boolean(externalAnimate || hovered),
    bind: {
      onMouseEnter: () => setHovered(true),
      onMouseLeave: () => setHovered(false),
    },
  };
}

/**
 * Escudo de boveda con ligero impulso elastico al pasar el cursor.
 */
export const AnimatedShieldIcon: React.FC<AnimatedIconProps> = ({
  className = "h-4 w-4",
  strokeWidth = 1.5,
  animate,
}) => {
  const { active, bind } = useHoverTrigger(animate);
  return (
    <motion.svg
      {...bind}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cn("shrink-0", className)}
      animate={active ? { scale: [1, 1.12, 1], y: [0, -1, 0] } : { scale: 1, y: 0 }}
      transition={{ duration: 0.38, ease: "easeOut" }}
      aria-hidden="true"
    >
      <path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" />
    </motion.svg>
  );
};

/**
 * Escudo con tic animado por trazado de ruta (ideal para Autenticador 2FA).
 */
export const AnimatedShieldCheckIcon: React.FC<AnimatedIconProps> = ({
  className = "h-4 w-4",
  strokeWidth = 1.5,
  animate,
}) => {
  const { active, bind } = useHoverTrigger(animate);
  return (
    <svg
      {...bind}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cn("shrink-0", className)}
      aria-hidden="true"
    >
      <path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" />
      <motion.path
        d="m9 12 2 2 4-4"
        initial={false}
        animate={active ? { pathLength: [0, 1], opacity: [0.4, 1] } : { pathLength: 1, opacity: 1 }}
        transition={{ duration: 0.35, ease: "easeOut" }}
      />
    </svg>
  );
};

/**
 * Candado cuyo arco se levanta y gira suavemente al pasar el cursor.
 */
export const AnimatedLockIcon: React.FC<AnimatedIconProps> = ({
  className = "h-4 w-4",
  strokeWidth = 1.5,
  animate,
}) => {
  const { active, bind } = useHoverTrigger(animate);
  return (
    <svg
      {...bind}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cn("shrink-0 overflow-visible", className)}
      aria-hidden="true"
    >
      <motion.path
        d="M7 11V7a5 5 0 0 1 10 0v4"
        animate={active ? { y: -1.5 } : { y: 0 }}
        transition={{ type: "spring", stiffness: 360, damping: 20 }}
      />
      <rect width="18" height="11" x="3" y="11" rx="2" ry="2" />
    </svg>
  );
};

/**
 * Llave que rota como al abrir una cerradura.
 */
export const AnimatedKeyIcon: React.FC<AnimatedIconProps> = ({
  className = "h-4 w-4",
  strokeWidth = 1.5,
  animate,
}) => {
  const { active, bind } = useHoverTrigger(animate);
  return (
    <motion.svg
      {...bind}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cn("shrink-0", className)}
      animate={active ? { rotate: [0, -18, 12, 0] } : { rotate: 0 }}
      transition={{ duration: 0.45, ease: "easeInOut" }}
      aria-hidden="true"
    >
      <path d="M2.586 17.414A2 2 0 0 0 2 18.828V21a1 1 0 0 0 1 1h3a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h1a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h.172a2 2 0 0 0 1.414-.586l.814-.814a6.5 6.5 0 1 0-4-4z" />
      <circle cx="16.5" cy="7.5" r=".5" fill="currentColor" />
    </motion.svg>
  );
};

/**
 * Flechas circulares de regeneracion con rotacion de 180 grados elastica.
 */
export const AnimatedRefreshIcon: React.FC<AnimatedIconProps> = ({
  className = "h-4 w-4",
  strokeWidth = 1.5,
  animate,
}) => {
  const { active, bind } = useHoverTrigger(animate);
  return (
    <motion.svg
      {...bind}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cn("shrink-0", className)}
      animate={active ? { rotate: 180 } : { rotate: 0 }}
      transition={{ type: "spring", stiffness: 260, damping: 20 }}
      aria-hidden="true"
    >
      <path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" />
      <path d="M21 3v5h-5" />
      <path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" />
      <path d="M8 16H3v5" />
    </motion.svg>
  );
};

/**
 * Pulso de actividad / salud con trazado animado de onda.
 */
export const AnimatedActivityIcon: React.FC<AnimatedIconProps> = ({
  className = "h-4 w-4",
  strokeWidth = 1.5,
  animate,
}) => {
  const { active, bind } = useHoverTrigger(animate);
  return (
    <svg
      {...bind}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cn("shrink-0", className)}
      aria-hidden="true"
    >
      <motion.path
        d="M22 12h-2.48a2 2 0 0 0-1.93 1.46l-2.35 8.36a.25.25 0 0 1-.48 0L9.24 2.18a.25.25 0 0 0-.48 0l-2.35 8.36A2 2 0 0 1 4.49 12H2"
        initial={false}
        animate={active ? { pathLength: [0.15, 1] } : { pathLength: 1 }}
        transition={{ duration: 0.5, ease: "easeOut" }}
      />
    </svg>
  );
};

/**
 * Enlace efimero (Send) con aproximacion elastica de eslabones.
 */
export const AnimatedLinkIcon: React.FC<AnimatedIconProps> = ({
  className = "h-4 w-4",
  strokeWidth = 1.5,
  animate,
}) => {
  const { active, bind } = useHoverTrigger(animate);
  return (
    <svg
      {...bind}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cn("shrink-0", className)}
      aria-hidden="true"
    >
      <motion.path
        d="M9 17H7A5 5 0 0 1 7 7h2"
        animate={active ? { x: 1.5 } : { x: 0 }}
        transition={{ type: "spring", stiffness: 320, damping: 20 }}
      />
      <motion.path
        d="M15 7h2a5 5 0 1 1 0 10h-2"
        animate={active ? { x: -1.5 } : { x: 0 }}
        transition={{ type: "spring", stiffness: 320, damping: 20 }}
      />
      <line x1="8" x2="16" y1="12" y2="12" />
    </svg>
  );
};

/**
 * Flechas opuestas de importacion y exportacion con desplazamiento cruzado.
 */
export const AnimatedTransferIcon: React.FC<AnimatedIconProps> = ({
  className = "h-4 w-4",
  strokeWidth = 1.5,
  animate,
}) => {
  const { active, bind } = useHoverTrigger(animate);
  return (
    <svg
      {...bind}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cn("shrink-0", className)}
      aria-hidden="true"
    >
      <motion.g
        animate={active ? { x: -2 } : { x: 0 }}
        transition={{ type: "spring", stiffness: 340, damping: 22 }}
      >
        <path d="M8 3 4 7l4 4" />
        <path d="M4 7h16" />
      </motion.g>
      <motion.g
        animate={active ? { x: 2 } : { x: 0 }}
        transition={{ type: "spring", stiffness: 340, damping: 22 }}
      >
        <path d="m16 21 4-4-4-4" />
        <path d="M20 17H4" />
      </motion.g>
    </svg>
  );
};

/**
 * Edificio de organizaciones con ligero ascenso vertical.
 */
export const AnimatedBuildingIcon: React.FC<AnimatedIconProps> = ({
  className = "h-4 w-4",
  strokeWidth = 1.5,
  animate,
}) => {
  const { active, bind } = useHoverTrigger(animate);
  return (
    <motion.svg
      {...bind}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cn("shrink-0", className)}
      animate={active ? { y: [0, -1.5, 0] } : { y: 0 }}
      transition={{ duration: 0.35, ease: "easeOut" }}
      aria-hidden="true"
    >
      <path d="M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18Z" />
      <path d="M6 12H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2" />
      <path d="M18 9h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-2" />
      <path d="M10 6h4" />
      <path d="M10 10h4" />
      <path d="M10 14h4" />
      <path d="M10 18h4" />
    </motion.svg>
  );
};

/**
 * Engranaje de ajustes con giro suave de 90 grados.
 */
export const AnimatedSettingsIcon: React.FC<AnimatedIconProps> = ({
  className = "h-4 w-4",
  strokeWidth = 1.5,
  animate,
}) => {
  const { active, bind } = useHoverTrigger(animate);
  return (
    <motion.svg
      {...bind}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cn("shrink-0", className)}
      animate={active ? { rotate: 90 } : { rotate: 0 }}
      transition={{ type: "spring", stiffness: 240, damping: 18 }}
      aria-hidden="true"
    >
      <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
      <circle cx="12" cy="12" r="3" />
    </motion.svg>
  );
};

/**
 * Icono de cierre de sesion con desplazamiento de la flecha hacia la salida.
 */
export const AnimatedLogOutIcon: React.FC<AnimatedIconProps> = ({
  className = "h-4 w-4",
  strokeWidth = 1.5,
  animate,
}) => {
  const { active, bind } = useHoverTrigger(animate);
  return (
    <svg
      {...bind}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cn("shrink-0", className)}
      aria-hidden="true"
    >
      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
      <motion.g
        animate={active ? { x: 2.5 } : { x: 0 }}
        transition={{ type: "spring", stiffness: 360, damping: 20 }}
      >
        <polyline points="16 17 21 12 16 7" />
        <line x1="21" x2="9" y1="12" y2="12" />
      </motion.g>
    </svg>
  );
};

/**
 * Grupo de usuarios con desplazamiento sutil de la silueta secundaria.
 */
export const AnimatedUsersIcon: React.FC<AnimatedIconProps> = ({
  className = "h-4 w-4",
  strokeWidth = 1.5,
  animate,
}) => {
  const { active, bind } = useHoverTrigger(animate);
  return (
    <svg
      {...bind}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cn("shrink-0", className)}
      aria-hidden="true"
    >
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <motion.g
        animate={active ? { x: 1.5 } : { x: 0 }}
        transition={{ type: "spring", stiffness: 320, damping: 20 }}
      >
        <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
        <path d="M16 3.13a4 4 0 0 1 0 7.75" />
      </motion.g>
    </svg>
  );
};

/**
 * Icono QR con pulso escalado en los bloques de escaneo.
 */
export const AnimatedQrCodeIcon: React.FC<AnimatedIconProps> = ({
  className = "h-4 w-4",
  strokeWidth = 1.5,
  animate,
}) => {
  const { active, bind } = useHoverTrigger(animate);
  return (
    <motion.svg
      {...bind}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cn("shrink-0", className)}
      animate={active ? { scale: [1, 1.09, 1] } : { scale: 1 }}
      transition={{ duration: 0.35, ease: "easeOut" }}
      aria-hidden="true"
    >
      <rect width="5" height="5" x="3" y="3" rx="1" />
      <rect width="5" height="5" x="16" y="3" rx="1" />
      <rect width="5" height="5" x="3" y="16" rx="1" />
      <path d="M21 16h-3a2 2 0 0 0-2 2v3" />
      <path d="M21 21v.01" />
      <path d="M12 7v3a2 2 0 0 1-2 2H7" />
      <path d="M3 12h.01" />
      <path d="M12 3h.01" />
      <path d="M12 16v.01" />
      <path d="M16 12h1" />
      <path d="M21 12v.01" />
      <path d="M12 21v-1" />
    </motion.svg>
  );
};
