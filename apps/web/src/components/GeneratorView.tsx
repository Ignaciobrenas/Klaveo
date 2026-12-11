// Generador estilo Bitwarden: coloreado por tipo de caracter, entropia en bits, presets rapidos e historial persistente
import React, { useEffect, useMemo, useState } from "react";
import { Copy, History, KeyRound, RefreshCw, Sparkles, Trash2 } from "lucide-react";
import {
  evaluatePasswordStrength,
  generatePassphrase,
  generatePassword,
  PASSPHRASE_WORDLIST,
} from "@klaveo/crypto";
import { type Locale, translate } from "@klaveo/shared";
import { AnimatedTabs, Badge, Button, Checkbox, Input, Switch } from "@klaveo/ui";

const GEN_HISTORY_KEY = "klaveo-web-generator-history-v1";

interface HistoryEntry {
  value: string;
  createdAt: string;
}

function loadHistory(): HistoryEntry[] {
  try {
    const raw = localStorage.getItem(GEN_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as HistoryEntry[];
    return Array.isArray(parsed) ? parsed.slice(0, 12) : [];
  } catch {
    return [];
  }
}

function saveHistory(list: HistoryEntry[]): void {
  try {
    localStorage.setItem(GEN_HISTORY_KEY, JSON.stringify(list.slice(0, 12)));
  } catch {
    // Ignorar cuota llena
  }
}

export const GeneratorView: React.FC<{
  locale: Locale;
  defaultLength?: number;
  defaultWords?: number;
  onDefaultsChange?: (patch: { generatorLength?: number; generatorWords?: number }) => void;
  onCopy: (label: string, value: string) => void;
}> = ({ locale, defaultLength = 20, defaultWords = 5, onDefaultsChange, onCopy }) => {
  const [mode, setMode] = useState<"password" | "passphrase">("password");
  const [length, setLength] = useState(defaultLength);
  const [uppercase, setUppercase] = useState(true);
  const [lowercase, setLowercase] = useState(true);
  const [digits, setDigits] = useState(true);
  const [symbols, setSymbols] = useState(true);
  const [excludeAmbiguous, setExcludeAmbiguous] = useState(true);
  const [words, setWords] = useState(defaultWords);
  const [separator, setSeparator] = useState("-");
  const [capitalize, setCapitalize] = useState(true);
  const [includeNumber, setIncludeNumber] = useState(true);
  const [seed, setSeed] = useState(0);
  const [history, setHistory] = useState<HistoryEntry[]>(() => loadHistory());

  const isEn = locale === "en";
  const t = (key: Parameters<typeof translate>[1], params?: Record<string, string | number>) =>
    translate(locale, key, params);

  const generated = useMemo(() => {
    void seed;
    try {
      if (mode === "password") {
        const safeLower = !uppercase && !lowercase && !digits && !symbols ? true : lowercase;
        return generatePassword({
          length,
          uppercase,
          lowercase: safeLower,
          digits,
          symbols,
          excludeAmbiguous,
        });
      }
      return generatePassphrase({ words, separator, capitalize, includeNumber });
    } catch {
      return "";
    }
  }, [
    mode,
    length,
    uppercase,
    lowercase,
    digits,
    symbols,
    excludeAmbiguous,
    words,
    separator,
    capitalize,
    includeNumber,
    seed,
  ]);

  // Guardar en historial local cuando se regenera explicitamente
  useEffect(() => {
    if (seed === 0 || !generated) return;
    setHistory((prev) => {
      const next = [
        { value: generated, createdAt: new Date().toLocaleTimeString() },
        ...prev.filter((h) => h.value !== generated),
      ].slice(0, 12);
      saveHistory(next);
      return next;
    });
  }, [seed, generated]);

  const entropyBits = useMemo(() => {
    if (mode === "passphrase") {
      const base = Math.log2(PASSPHRASE_WORDLIST.length) * words;
      return Math.round(base + (includeNumber ? Math.log2(10 * words) : 0));
    }
    let pool = 0;
    if (uppercase) pool += excludeAmbiguous ? 24 : 26;
    if (lowercase) pool += excludeAmbiguous ? 25 : 26;
    if (digits) pool += excludeAmbiguous ? 8 : 10;
    if (symbols) pool += 23;
    if (pool <= 1) pool = 26;
    return Math.round(Math.log2(pool) * length);
  }, [mode, length, uppercase, lowercase, digits, symbols, excludeAmbiguous, words, includeNumber]);

  const strength = evaluatePasswordStrength(generated);

  const applyPreset = (preset: "standard" | "max" | "pin" | "phrase") => {
    if (preset === "standard") {
      setMode("password");
      setLength(20);
      setUppercase(true);
      setLowercase(true);
      setDigits(true);
      setSymbols(true);
      setExcludeAmbiguous(true);
    } else if (preset === "max") {
      setMode("password");
      setLength(32);
      setUppercase(true);
      setLowercase(true);
      setDigits(true);
      setSymbols(true);
      setExcludeAmbiguous(false);
    } else if (preset === "pin") {
      setMode("password");
      setLength(8);
      setUppercase(false);
      setLowercase(false);
      setDigits(true);
      setSymbols(false);
      setExcludeAmbiguous(false);
    } else {
      setMode("passphrase");
      setWords(5);
      setSeparator("-");
      setCapitalize(true);
      setIncludeNumber(true);
    }
    setSeed((s) => s + 1);
  };

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-5 p-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-[18px] font-semibold tracking-tight text-text">{t("gen.title")}</h2>
          <p className="mt-0.5 text-caption">{t("gen.subtitle")}</p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: "standard" as const, label: isEn ? "Standard 20" : "Estándar 20" },
            { id: "max" as const, label: isEn ? "Max 32" : "Máxima 32" },
            { id: "pin" as const, label: "PIN 8" },
            { id: "phrase" as const, label: isEn ? "5-word phrase" : "Frase 5 palabras" },
          ].map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => applyPreset(p.id)}
              className="rounded-pill border border-border bg-surface px-2.5 py-1 text-[11.5px] font-medium text-muted hover:border-primary hover:text-text cursor-pointer"
            >
              {p.label}
            </button>
          ))}
        </div>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-[1.35fr_1fr] gap-5 items-start">
        <div className="flex flex-col gap-4">
          {/* Caja principal de previsualizacion con coloreado por caracter estilo Bitwarden */}
          <div className="rounded-panel border border-border bg-surface p-5">
            <div className="flex items-center justify-between gap-3 rounded-card border border-border bg-bg px-4 py-4">
              <code className="break-all text-[18px] leading-relaxed text-secret">
                {generated.split("").map((ch, idx) => {
                  const colorClass = /[0-9]/.test(ch)
                    ? "text-info font-semibold"
                    : /[^A-Za-z0-9]/.test(ch)
                      ? "text-accent font-semibold"
                      : "text-text";
                  return (
                    <span key={idx} className={colorClass}>
                      {ch}
                    </span>
                  );
                })}
              </code>
              <div className="flex shrink-0 items-center gap-1.5">
                <Button
                  size="compact"
                  variant="secondary"
                  onClick={() => setSeed((s) => s + 1)}
                  aria-label={t("gen.regenerate")}
                >
                  <RefreshCw className="h-4 w-4" strokeWidth={1.6} />
                </Button>
                <Button size="compact" onClick={() => onCopy(t("vault.password"), generated)}>
                  <Copy className="h-4 w-4" strokeWidth={1.6} />
                  {t("common.copy")}
                </Button>
              </div>
            </div>

            <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 text-[12.5px]">
              <div className="flex items-center gap-2">
                <span className="text-muted">{t("gen.estimatedStrength")}:</span>
                <Badge variant={strength.score >= 3 ? "primary" : "warning"}>
                  {strength.label}
                </Badge>
              </div>
              <span className="font-mono text-[12px] text-accent">
                ~{entropyBits} bits {isEn ? "entropy" : "de entropía"}
              </span>
            </div>
          </div>

          {/* Controles de configuracion */}
          <div className="rounded-panel border border-border bg-surface p-5 flex flex-col gap-4">
            <AnimatedTabs
              layoutId="generator-mode-tab"
              value={mode}
              onChange={setMode}
              tabs={[
                { id: "password", label: t("gen.modePassword"), icon: KeyRound },
                { id: "passphrase", label: t("gen.modePassphrase"), icon: Sparkles },
              ]}
            />

            {mode === "password" ? (
              <>
                <div className="flex flex-col gap-1.5">
                  <div className="flex justify-between text-[13px]">
                    <span className="font-medium text-text">{t("gen.length")}</span>
                    <span className="text-secret text-accent">
                      {t("gen.characters", { count: length })}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={6}
                    max={64}
                    value={length}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setLength(val);
                      onDefaultsChange?.({ generatorLength: val });
                    }}
                    className="accent-[var(--primary)]"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3 pt-1">
                  <Checkbox
                    checked={uppercase}
                    onCheckedChange={setUppercase}
                    label={t("gen.uppercase")}
                  />
                  <Checkbox
                    checked={lowercase}
                    onCheckedChange={setLowercase}
                    label={t("gen.lowercase")}
                  />
                  <Checkbox checked={digits} onCheckedChange={setDigits} label={t("gen.digits")} />
                  <Checkbox
                    checked={symbols}
                    onCheckedChange={setSymbols}
                    label={t("gen.symbols")}
                  />
                </div>
                <Switch
                  checked={excludeAmbiguous}
                  onCheckedChange={setExcludeAmbiguous}
                  label={t("gen.excludeAmbiguous")}
                  description={t("gen.excludeAmbiguousDesc")}
                />
              </>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <Input
                    label={t("gen.words")}
                    type="number"
                    min={3}
                    max={12}
                    value={words}
                    onChange={(e) =>
                      setWords(Math.max(3, Math.min(12, Number(e.target.value) || 5)))
                    }
                  />
                  <Input
                    label={t("gen.separator")}
                    value={separator}
                    maxLength={4}
                    onChange={(e) => setSeparator(e.target.value)}
                  />
                </div>
                <Switch
                  checked={capitalize}
                  onCheckedChange={setCapitalize}
                  label={t("gen.capitalize")}
                />
                <Switch
                  checked={includeNumber}
                  onCheckedChange={setIncludeNumber}
                  label={t("gen.includeNumber")}
                />
              </>
            )}
          </div>
        </div>

        {/* Panel lateral de Historial del Generador estilo Bitwarden */}
        <aside className="rounded-panel border border-border bg-surface overflow-hidden">
          <div className="flex items-center justify-between border-b border-border px-4 py-3">
            <div className="flex items-center gap-2 text-[13px] font-semibold text-text">
              <History className="h-4 w-4 text-accent" strokeWidth={1.6} />
              <span>{isEn ? "Password History" : "Historial"}</span>
              <Badge variant="neutral">{history.length}</Badge>
            </div>
            {history.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setHistory([]);
                  saveHistory([]);
                }}
                className="inline-flex items-center gap-1 text-[11.5px] text-muted hover:text-danger cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                {isEn ? "Clear" : "Limpiar"}
              </button>
            )}
          </div>

          {history.length === 0 ? (
            <div className="px-4 py-8 text-center text-[12px] text-muted">
              {isEn
                ? "Regenerate a password to keep local history here."
                : "Regenera una contraseña para guardar el historial local aquí."}
            </div>
          ) : (
            <div className="divide-y divide-border max-h-[420px] overflow-y-auto">
              {history.map((item) => (
                <div
                  key={`${item.value}-${item.createdAt}`}
                  className="flex items-center justify-between gap-2 px-3.5 py-2.5 hover:bg-raised/60"
                >
                  <div className="min-w-0">
                    <div className="truncate font-mono text-[12.5px] text-text">{item.value}</div>
                    <div className="text-[11px] text-muted">{item.createdAt}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onCopy(t("vault.password"), item.value)}
                    aria-label={t("common.copy")}
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-control text-muted hover:bg-raised hover:text-text cursor-pointer"
                  >
                    <Copy className="h-3.5 w-3.5" strokeWidth={1.6} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
};
