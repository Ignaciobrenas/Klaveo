// Informe de salud de la boveda: debiles, reutilizadas, expuestas (HIBP k-anonimato), sin 2FA y URLs inseguras
import React, { useMemo, useState } from "react";
import { AlertTriangle, Globe, KeyRound, ShieldAlert, ShieldCheck } from "lucide-react";
import {
  buildHibpKAnonymityHash,
  evaluatePasswordStrength,
  parseHibpRangeResponse,
} from "@klaveo/crypto";
import { isInsecureUrl } from "@klaveo/shared";
import { Badge, Banner, Button } from "@klaveo/ui";
import type { VaultCipher } from "../state/vaultStore.js";

export const HealthReportView: React.FC<{
  ciphers: VaultCipher[];
  onOpenCipher: (id: string) => void;
}> = ({ ciphers, onOpenCipher }) => {
  const [hibpResults, setHibpResults] = useState<Record<string, number>>({});
  const [checkingHibp, setCheckingHibp] = useState(false);
  const [hibpStatus, setHibpStatus] = useState<string | null>(null);

  const activeLogins = useMemo(
    () => ciphers.filter((c) => !c.deletedAt && c.type === "login" && c.data.login),
    [ciphers],
  );

  const analysis = useMemo(() => {
    const weak: VaultCipher[] = [];
    const passwordCounts = new Map<string, VaultCipher[]>();
    const missingTotp: VaultCipher[] = [];
    const insecureUrls: VaultCipher[] = [];

    for (const c of activeLogins) {
      const pw = c.data.login?.password ?? "";
      if (pw) {
        const s = evaluatePasswordStrength(pw);
        if (s.score <= 2) weak.push(c);
        const list = passwordCounts.get(pw) ?? [];
        list.push(c);
        passwordCounts.set(pw, list);
      }
      if (!c.data.login?.totpSecret) {
        missingTotp.push(c);
      }
      if (c.data.login?.uris.some((u) => isInsecureUrl(u.uri))) {
        insecureUrls.push(c);
      }
    }

    const reused = Array.from(passwordCounts.values())
      .filter((list) => list.length > 1)
      .flat();

    return { weak, reused, missingTotp, insecureUrls };
  }, [activeLogins]);

  const runHibpCheck = async () => {
    setCheckingHibp(true);
    setHibpStatus(null);
    const next: Record<string, number> = {};
    try {
      for (const c of activeLogins) {
        const pw = c.data.login?.password;
        if (!pw) continue;
        const { prefix, suffix } = await buildHibpKAnonymityHash(pw);
        const res = await fetch(`https://api.pwnedpasswords.com/range/${prefix}`);
        if (res.ok) {
          const text = await res.text();
          next[c.id] = parseHibpRangeResponse(text, suffix);
        }
      }
      setHibpResults(next);
      setHibpStatus("Comprobacion k-anonima completada. Solo se enviaron los 5 primeros caracteres SHA-1.");
    } catch {
      setHibpStatus("No se pudo conectar con la API de HIBP en este entorno de red.");
    } finally {
      setCheckingHibp(false);
    }
  };

  const exposedItems = activeLogins.filter((c) => (hibpResults[c.id] ?? 0) > 0);

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6 p-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-title text-text">Informe de salud de la boveda</h1>
          <p className="mt-1 text-caption">
            Analisis ejecutado integramente en tu navegador sobre {activeLogins.length} accesos activos.
          </p>
        </div>
        <Button onClick={runHibpCheck} loading={checkingHibp} variant="secondary">
          <ShieldAlert className="h-4 w-4" strokeWidth={1.5} />
          Comprobar brechas (HIBP)
        </Button>
      </header>

      {hibpStatus && <Banner variant="info">{hibpStatus}</Banner>}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          { label: "Contraseñas debiles", count: analysis.weak.length, icon: AlertTriangle, danger: analysis.weak.length > 0 },
          { label: "Reutilizadas", count: analysis.reused.length, icon: KeyRound, danger: analysis.reused.length > 0 },
          { label: "Expuestas en brechas", count: exposedItems.length, icon: ShieldAlert, danger: exposedItems.length > 0 },
          { label: "URLs HTTP inseguras", count: analysis.insecureUrls.length, icon: Globe, danger: analysis.insecureUrls.length > 0 },
        ].map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="rounded-panel border border-border bg-surface p-4 flex flex-col gap-2"
            >
              <div className="flex items-center justify-between text-muted">
                <span className="text-[12px]">{card.label}</span>
                <Icon className="h-4 w-4" strokeWidth={1.5} />
              </div>
              <div className="flex items-baseline justify-between">
                <span className="text-[24px] font-semibold text-text text-secret">{card.count}</span>
                <Badge variant={card.danger ? "danger" : "primary"}>
                  {card.danger ? "Revisar" : "Correcto"}
                </Badge>
              </div>
            </div>
          );
        })}
      </div>

      <section className="rounded-panel border border-border bg-surface p-5">
        <h2 className="text-[15px] font-semibold text-text mb-3">
          Elementos con oportunidades de mejora
        </h2>
        <div className="divide-y divide-border">
          {analysis.weak.length === 0 &&
          analysis.reused.length === 0 &&
          analysis.insecureUrls.length === 0 &&
          exposedItems.length === 0 ? (
            <div className="flex items-center gap-2.5 py-6 text-[13px] text-accent">
              <ShieldCheck className="h-5 w-5" strokeWidth={1.5} />
              Todas las contraseñas analizadas cumplen criterios adecuados de higiene.
            </div>
          ) : (
            [...new Set([...analysis.weak, ...analysis.reused, ...analysis.insecureUrls, ...exposedItems])].map(
              (item) => (
                <div key={item.id} className="flex items-center justify-between gap-3 py-3 text-[13px]">
                  <div>
                    <div className="font-medium text-text">{item.data.name}</div>
                    <div className="text-caption">{item.data.login?.username}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    {analysis.weak.includes(item) && <Badge variant="warning">Debil</Badge>}
                    {analysis.reused.includes(item) && <Badge variant="danger">Reutilizada</Badge>}
                    {analysis.insecureUrls.includes(item) && <Badge variant="warning">HTTP</Badge>}
                    {(hibpResults[item.id] ?? 0) > 0 && (
                      <Badge variant="danger">Expuesta ({hibpResults[item.id]})</Badge>
                    )}
                    <Button size="compact" variant="ghost" onClick={() => onOpenCipher(item.id)}>
                      Abrir
                    </Button>
                  </div>
                </div>
              ),
            )
          )}
        </div>
      </section>
    </div>
  );
};
