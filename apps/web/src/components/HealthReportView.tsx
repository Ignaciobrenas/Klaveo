// Informe de salud localizado (es/en) con tarjetas redondeadas y analisis k-anonimo HIBP
import React, { useMemo, useState } from "react";
import { AlertTriangle, Globe, KeyRound, ShieldAlert, ShieldCheck } from "lucide-react";
import {
  buildHibpKAnonymityHash,
  evaluatePasswordStrength,
  parseHibpRangeResponse,
} from "@klaveo/crypto";
import { isInsecureUrl, type Locale, translate } from "@klaveo/shared";
import { Badge, Banner, Button, MotionCard, ScoreGauge, SpotlightCard, VaultSecurityBento } from "@klaveo/ui";
import type { VaultCipher } from "../state/vaultStore.js";
import { IndeterminateBar, SkeletonLines, Spinner } from "./ui/xevrion-loader-set.js";

export const HealthReportView: React.FC<{
  locale: Locale;
  ciphers: VaultCipher[];
  onOpenCipher: (id: string) => void;
}> = ({ locale, ciphers, onOpenCipher }) => {
  const [hibpResults, setHibpResults] = useState<Record<string, number>>({});
  const [checkingHibp, setCheckingHibp] = useState(false);
  const [hibpCompleted, setHibpCompleted] = useState(false);
  const [hibpStatus, setHibpStatus] = useState<string | null>(null);

  const t = (key: Parameters<typeof translate>[1], params?: Record<string, string | number>) =>
    translate(locale, key, params);

  const activeLogins = useMemo(
    () => ciphers.filter((c) => !c.deletedAt && c.type === "login" && c.data.login),
    [ciphers],
  );

  const analysis = useMemo(() => {
    const weak: VaultCipher[] = [];
    const passwordCounts = new Map<string, VaultCipher[]>();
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
      if (c.data.login?.uris.some((u) => isInsecureUrl(u.uri))) {
        insecureUrls.push(c);
      }
    }

    const reused = Array.from(passwordCounts.values())
      .filter((list) => list.length > 1)
      .flat();

    return { weak, reused, insecureUrls };
  }, [activeLogins]);

  const runHibpCheck = async () => {
    setCheckingHibp(true);
    setHibpCompleted(false);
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
      setHibpCompleted(true);
      setHibpStatus(t("health.hibpDone"));
    } catch {
      setHibpCompleted(false);
      setHibpStatus(t("health.hibpOffline"));
    } finally {
      setCheckingHibp(false);
    }
  };

  const exposedItems = activeLogins.filter((c) => (hibpResults[c.id] ?? 0) > 0);
  const with2faCount = activeLogins.filter((c) => Boolean(c.data.login?.totpSecret)).length;
  const twoFaCoverage =
    activeLogins.length > 0 ? Math.round((with2faCount / activeLogins.length) * 100) : 100;
  const securityScore =
    activeLogins.length === 0
      ? 100
      : Math.max(
          0,
          Math.min(
            100,
            100 -
              analysis.weak.length * 14 -
              analysis.reused.length * 12 -
              exposedItems.length * 20 -
              analysis.insecureUrls.length * 8 -
              Math.round(((100 - twoFaCoverage) * 15) / 100),
          ),
        );

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6 p-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-title text-text">{t("health.title")}</h1>
          <p className="mt-1 text-caption">{t("health.subtitle", { count: activeLogins.length })}</p>
        </div>
        <Button onClick={runHibpCheck} loading={checkingHibp} variant="secondary">
          <ShieldAlert className="h-4 w-4" strokeWidth={1.5} />
          {t("health.checkHibp")}
        </Button>
      </header>

      {(checkingHibp || hibpCompleted) && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-panel border border-border bg-surface px-4 py-3 shadow-panel">
          <div className="flex items-center gap-3.5">
            <Spinner
              done={hibpCompleted && !checkingHibp}
              label={locale === "en" ? "Checking breaches" : "Comprobando brechas"}
              doneLabel={locale === "en" ? "Check finished" : "Comprobación finalizada"}
            />
            <SkeletonLines
              done={hibpCompleted && !checkingHibp}
              title={
                locale === "en"
                  ? `HIBP k-anonymity (${activeLogins.length})`
                  : `HIBP k-anónimo (${activeLogins.length})`
              }
              detail={
                exposedItems.length === 0
                  ? locale === "en"
                    ? "No exposed passwords"
                    : "Sin contraseñas expuestas"
                  : t("health.badgeExposed", { count: exposedItems.length })
              }
              className="w-56"
            />
          </div>
          <IndeterminateBar
            done={hibpCompleted && !checkingHibp}
            className="w-36"
          />
        </div>
      )}

      {hibpStatus && <Banner variant="info">{hibpStatus}</Banner>}

      <VaultSecurityBento
        title={t("auth.zeroKnowledgeTitle")}
        subtitle={
          locale === "en"
            ? "Every item is encrypted client-side before leaving your browser."
            : locale === "ca"
              ? "Cada element es xifra al navegador abans de sortir del dispositiu."
              : "Cada elemento se cifra en tu navegador antes de salir del dispositivo."
        }
        statusLabel={t("common.enabled")}
      />

      <MotionCard className="p-6 flex flex-wrap items-center justify-between gap-6" interactive={false}>
        <div className="flex items-center gap-6">
          <ScoreGauge score={securityScore} label={t("auth2fa.scoreTitle")} size={116} />
          <div className="flex flex-col gap-1.5">
            <h2 className="text-[16px] font-semibold text-text">{t("auth2fa.scoreTitle")}</h2>
            <p className="text-caption max-w-md">{t("health.subtitle", { count: activeLogins.length })}</p>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <Badge variant={twoFaCoverage >= 70 ? "primary" : "warning"}>
                {t("auth2fa.score2faCoverage")}: {twoFaCoverage} %
              </Badge>
              <Badge variant={analysis.weak.length === 0 ? "primary" : "danger"}>
                {t("health.weak")}: {analysis.weak.length}
              </Badge>
            </div>
          </div>
        </div>
      </MotionCard>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        {[
          { label: t("health.weak"), count: analysis.weak.length, icon: AlertTriangle, danger: analysis.weak.length > 0 },
          { label: t("health.reused"), count: analysis.reused.length, icon: KeyRound, danger: analysis.reused.length > 0 },
          { label: t("health.exposed"), count: exposedItems.length, icon: ShieldAlert, danger: exposedItems.length > 0 },
          { label: t("health.insecureUrls"), count: analysis.insecureUrls.length, icon: Globe, danger: analysis.insecureUrls.length > 0 },
        ].map((card) => {
          const Icon = card.icon;
          return (
            <SpotlightCard key={card.label} className="p-4 flex flex-col gap-2">
              <div className="flex items-center justify-between text-muted">
                <span className="text-[12px]">{card.label}</span>
                <Icon className="h-4 w-4 text-accent" strokeWidth={1.5} />
              </div>
              <div className="mt-2 flex items-baseline justify-between">
                <span className="text-[24px] font-semibold text-text text-secret">{card.count}</span>
                <Badge variant={card.danger ? "danger" : "primary"}>
                  {card.danger ? t("health.review") : t("health.ok")}
                </Badge>
              </div>
            </SpotlightCard>
          );
        })}
      </div>

      <section className="rounded-panel border border-border bg-surface p-5 shadow-panel">
        <h2 className="text-[15px] font-semibold text-text mb-3">{t("health.improvementsTitle")}</h2>
        <div className="divide-y divide-border">
          {analysis.weak.length === 0 &&
          analysis.reused.length === 0 &&
          analysis.insecureUrls.length === 0 &&
          exposedItems.length === 0 ? (
            <div className="flex items-center gap-2.5 py-6 text-[13px] text-accent">
              <ShieldCheck className="h-5 w-5" strokeWidth={1.5} />
              {t("health.allGood")}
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
                    {analysis.weak.includes(item) && <Badge variant="warning">{t("health.badgeWeak")}</Badge>}
                    {analysis.reused.includes(item) && <Badge variant="danger">{t("health.badgeReused")}</Badge>}
                    {analysis.insecureUrls.includes(item) && <Badge variant="warning">HTTP</Badge>}
                    {(hibpResults[item.id] ?? 0) > 0 && (
                      <Badge variant="danger">
                        {t("health.badgeExposed", { count: hibpResults[item.id]! })}
                      </Badge>
                    )}
                    <Button size="compact" variant="ghost" onClick={() => onOpenCipher(item.id)}>
                      {t("common.open")}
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
