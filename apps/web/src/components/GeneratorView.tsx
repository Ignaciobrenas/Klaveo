// Generador de contraseñas y frases de paso con vista previa y medidor local
import React, { useMemo, useState } from "react";
import { Copy, RefreshCw } from "lucide-react";
import {
  evaluatePasswordStrength,
  generatePassphrase,
  generatePassword,
} from "@klaveo/crypto";
import { Badge, Button, Checkbox, Input, Select, Switch } from "@klaveo/ui";

export const GeneratorView: React.FC<{
  onCopy: (label: string, value: string) => void;
}> = ({ onCopy }) => {
  const [mode, setMode] = useState<"password" | "passphrase">("password");
  const [length, setLength] = useState(20);
  const [uppercase, setUppercase] = useState(true);
  const [lowercase, setLowercase] = useState(true);
  const [digits, setDigits] = useState(true);
  const [symbols, setSymbols] = useState(true);
  const [excludeAmbiguous, setExcludeAmbiguous] = useState(true);
  const [words, setWords] = useState(5);
  const [separator, setSeparator] = useState("-");
  const [capitalize, setCapitalize] = useState(true);
  const [includeNumber, setIncludeNumber] = useState(true);
  const [seed, setSeed] = useState(0);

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
        <h1 className="text-title text-text">Generador de contraseñas</h1>
        <p className="mt-1 text-caption">
          Generacion criptografica local mediante WebCrypto sin sesgo de modulo.
        </p>
      </header>

      <div className="rounded-panel border border-border bg-surface p-5">
        <div className="flex items-center justify-between gap-3 rounded-control border border-border bg-bg px-4 py-4">
          <code className="break-all text-[18px] text-accent text-secret">{generated}</code>
          <div className="flex shrink-0 items-center gap-1.5">
            <Button
              size="compact"
              variant="secondary"
              onClick={() => setSeed((s) => s + 1)}
              aria-label="Regenerar"
            >
              <RefreshCw className="h-4 w-4" strokeWidth={1.5} />
            </Button>
            <Button size="compact" onClick={() => onCopy("Contraseña generada", generated)}>
              <Copy className="h-4 w-4" strokeWidth={1.5} />
              Copiar
            </Button>
          </div>
        </div>
        <div className="mt-3 flex items-center justify-between text-[13px]">
          <span className="text-muted">Fortaleza estimada</span>
          <Badge variant={strength.score >= 3 ? "primary" : "warning"}>{strength.label}</Badge>
        </div>
      </div>

      <div className="rounded-panel border border-border bg-surface p-5 flex flex-col gap-4">
        <Select
          label="Modo"
          value={mode}
          onChange={(e) => setMode(e.target.value as "password" | "passphrase")}
          options={[
            { value: "password", label: "Contraseña aleatoria" },
            { value: "passphrase", label: "Frase de paso memorable" },
          ]}
        />

        {mode === "password" ? (
          <>
            <div className="flex flex-col gap-1.5">
              <div className="flex justify-between text-[13px]">
                <span className="font-medium text-text">Longitud</span>
                <span className="text-secret text-accent">{length} caracteres</span>
              </div>
              <input
                type="range"
                min={8}
                max={64}
                value={length}
                onChange={(e) => setLength(Number(e.target.value))}
                className="accent-[var(--primary)]"
              />
            </div>
            <div className="grid grid-cols-2 gap-3 pt-1">
              <Checkbox checked={uppercase} onCheckedChange={setUppercase} label="Mayusculas (A-Z)" />
              <Checkbox checked={lowercase} onCheckedChange={setLowercase} label="Minusculas (a-z)" />
              <Checkbox checked={digits} onCheckedChange={setDigits} label="Numeros (0-9)" />
              <Checkbox checked={symbols} onCheckedChange={setSymbols} label="Simbolos (!@#$)" />
            </div>
            <Switch
              checked={excludeAmbiguous}
              onCheckedChange={setExcludeAmbiguous}
              label="Evitar caracteres ambiguos"
              description="Excluye I, l, 1, O y 0 para facilitar la lectura."
            />
          </>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3">
              <Input
                label="Numero de palabras"
                type="number"
                min={3}
                max={12}
                value={words}
                onChange={(e) => setWords(Math.max(3, Math.min(12, Number(e.target.value) || 5)))}
              />
              <Input
                label="Separador"
                value={separator}
                maxLength={4}
                onChange={(e) => setSeparator(e.target.value)}
              />
            </div>
            <Switch
              checked={capitalize}
              onCheckedChange={setCapitalize}
              label="Capitalizar palabras"
            />
            <Switch
              checked={includeNumber}
              onCheckedChange={setIncludeNumber}
              label="Incluir un digito aleatorio"
            />
          </>
        )}
      </div>
    </div>
  );
};
