// Generador de contraseñas y frases de paso completamente localizado (es/en) con bordes redondeados
import React, { useMemo, useState } from "react";
import { Copy, KeyRound, RefreshCw, Sparkles } from "lucide-react";
import {
  evaluatePasswordStrength,
  generatePassphrase,
  generatePassword,
} from "@klaveo/crypto";
import { type Locale, translate } from "@klaveo/shared";
import { AnimatedTabs, Badge, Button, Checkbox, Input, Select, SpotlightCard, Switch } from "@klaveo/ui";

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

  const t = (key: Parameters<typeof translate>[1], params?: Record<string, string | number>) =>
    translate(locale, key, params);

  const generated = useMemo(() => {
    void seed;
    try {
      if (mode === "password") {
        return generatePassword({
          length,
          uppercase,
          lowercase,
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

  const strength = evaluatePasswordStrength(generated);

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6 p-6">
      <header>
        <h1 className="text-title text-text">{t("gen.title")}</h1>
        <p className="mt-1 text-caption">{t("gen.subtitle")}</p>
      </header>

      <SpotlightCard className="p-5">
        <div className="flex items-center justify-between gap-3 rounded-card border border-border bg-bg px-4 py-4">
          <code className="break-all text-[18px] text-accent text-secret">{generated}</code>
          <div className="flex shrink-0 items-center gap-1.5">
            <Button
              size="compact"
              variant="secondary"
              onClick={() => setSeed((s) => s + 1)}
              aria-label={t("gen.regenerate")}
            >
              <RefreshCw className="h-4 w-4" strokeWidth={1.5} />
            </Button>
            <Button size="compact" onClick={() => onCopy(t("vault.password"), generated)}>
              <Copy className="h-4 w-4" strokeWidth={1.5} />
              {t("common.copy")}
            </Button>
          </div>
        </div>
        <div className="mt-3 flex items-center justify-between text-[13px]">
          <span className="text-muted">{t("gen.estimatedStrength")}</span>
          <Badge variant={strength.score >= 3 ? "primary" : "warning"}>{strength.label}</Badge>
        </div>
      </SpotlightCard>

      <div className="rounded-panel border border-border bg-surface p-5 shadow-panel flex flex-col gap-4">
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
                <span className="text-secret text-accent">{t("gen.characters", { count: length })}</span>
              </div>
              <input
                type="range"
                min={8}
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
              <Checkbox checked={uppercase} onCheckedChange={setUppercase} label={t("gen.uppercase")} />
              <Checkbox checked={lowercase} onCheckedChange={setLowercase} label={t("gen.lowercase")} />
              <Checkbox checked={digits} onCheckedChange={setDigits} label={t("gen.digits")} />
              <Checkbox checked={symbols} onCheckedChange={setSymbols} label={t("gen.symbols")} />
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
                onChange={(e) => setWords(Math.max(3, Math.min(12, Number(e.target.value) || 5)))}
              />
              <Input
                label={t("gen.separator")}
                value={separator}
                maxLength={4}
                onChange={(e) => setSeparator(e.target.value)}
              />
            </div>
            <Switch checked={capitalize} onCheckedChange={setCapitalize} label={t("gen.capitalize")} />
            <Switch
              checked={includeNumber}
              onCheckedChange={setIncludeNumber}
              label={t("gen.includeNumber")}
            />
          </>
        )}
      </div>
    </div>
  );
};
