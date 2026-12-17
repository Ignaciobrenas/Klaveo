// Controles accesibles y redondeados para alternar tema (oscuro/claro/sistema) e idioma (ES/EN)
import React, { useEffect, useState } from "react";
import { Languages, Monitor, Moon, Sun } from "lucide-react";
import {
  type Locale,
  loadStoredLocale,
  saveLocale,
  translate,
} from "@klaveo/shared";
import {
  applyTheme,
  cn,
  loadStoredTheme,
  subscribeThemeChanges,
  type ThemeMode,
} from "../utils.js";

/**
 * Hook reactivo para gestionar el tema oscuro/claro/sistema con sincronizacion entre pestanas y SO.
 */
export function useTheme() {
  const [theme, setThemeState] = useState<ThemeMode>(() => loadStoredTheme());

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  useEffect(() => {
    return subscribeThemeChanges(
      () => theme,
      (synced) => setThemeState(synced),
    );
  }, [theme]);

  const setTheme = (next: ThemeMode) => {
    applyTheme(next);
    setThemeState(next);
  };

  return { theme, setTheme };
}

/**
 * Hook reactivo para gestionar el idioma (es/en) con persistencia en localStorage.
 */
export function useLocale() {
  const [locale, setLocaleState] = useState<Locale>(() => loadStoredLocale());

  useEffect(() => {
    saveLocale(locale);
  }, [locale]);

  const setLocale = (next: Locale) => {
    saveLocale(next);
    setLocaleState(next);
  };

  return { locale, setLocale };
}

export interface ThemeToggleProps {
  theme: ThemeMode;
  onChange: (theme: ThemeMode) => void;
  locale?: Locale;
  compact?: boolean;
  className?: string;
}

/**
 * Selector segmentado redondeado para elegir modo oscuro, claro o sistema con iconos Lucide.
 */
export const ThemeToggle: React.FC<ThemeToggleProps> = ({
  theme,
  onChange,
  locale = "es",
  compact = false,
  className,
}) => {
  const options: Array<{
    id: ThemeMode;
    label: string;
    icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  }> = [
    { id: "dark", label: translate(locale, "common.themeDark"), icon: Moon },
    { id: "light", label: translate(locale, "common.themeLight"), icon: Sun },
    { id: "system", label: translate(locale, "common.themeSystem"), icon: Monitor },
  ];

  return (
    <div
      role="group"
      aria-label={translate(locale, "common.switchTheme")}
      className={cn(
        "inline-flex items-center gap-0.5 rounded-pill border border-border bg-bg p-0.5",
        className,
      )}
    >
      {options.map((opt) => {
        const Icon = opt.icon;
        const active = theme === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            onClick={() => onChange(opt.id)}
            aria-pressed={active}
            title={opt.label}
            className={cn(
              "inline-flex items-center justify-center gap-1 rounded-pill transition-all duration-150 active:scale-95 cursor-pointer",
              compact ? "h-7 px-2 text-[11px]" : "h-7 px-2.5 text-[12px]",
              active
                ? "bg-raised text-text font-medium shadow-sm border border-border"
                : "text-muted hover:text-text border border-transparent",
            )}
          >
            <Icon className="h-3.5 w-3.5 shrink-0" strokeWidth={1.6} />
            {!compact && <span>{opt.label}</span>}
          </button>
        );
      })}
    </div>
  );
};

export interface LocaleToggleProps {
  locale: Locale;
  onChange: (locale: Locale) => void;
  className?: string;
}

/**
 * Selector compacto redondeado para cambiar entre Español (ES), Catalán (CA) e Inglés (EN).
 */
export const LocaleToggle: React.FC<LocaleToggleProps> = ({
  locale,
  onChange,
  className,
}) => {
  const items: Array<{ id: Locale; label: string; title: string }> = [
    { id: "es", label: "ES", title: "Español" },
    { id: "ca", label: "CA", title: "Català" },
    { id: "en", label: "EN", title: "English" },
  ];

  return (
    <div
      role="group"
      aria-label={translate(locale, "common.switchLanguage")}
      className={cn(
        "inline-flex items-center gap-0.5 rounded-pill border border-border bg-bg p-0.5",
        className,
      )}
    >
      <span className="pl-2 pr-1 text-muted" aria-hidden="true">
        <Languages className="h-3.5 w-3.5" strokeWidth={1.6} />
      </span>
      {items.map((item) => {
        const active = locale === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onChange(item.id)}
            aria-pressed={active}
            title={item.title}
            className={cn(
              "h-7 rounded-pill px-2.5 text-[11px] font-medium transition-all duration-150 active:scale-95 cursor-pointer",
              active
                ? "bg-raised text-text border border-border shadow-sm"
                : "text-muted hover:text-text border border-transparent",
            )}
          >
            {item.label}
          </button>
        );
      })}
    </div>
  );
};
