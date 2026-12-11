// Dashboard de salud de seguridad estilo Bitwarden (plano, sin gradientes) con filtros interactivos, distribucion de fortaleza, HIBP k-anonimo y exportacion de auditoria
import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  Download,
  Globe,
  KeyRound,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
} from "lucide-react";
import {
  buildHibpKAnonymityHash,
  evaluatePasswordStrength,
  parseHibpRangeResponse,
} from "@klaveo/crypto";
import { isInsecureUrl, type Locale, translate } from "@klaveo/shared";
import { Badge, Banner, BitwardenCipherAvatar, Button, ScoreGauge } from "@klaveo/ui";
import type { VaultCipher } from "../state/vaultStore.js";
import { IndeterminateBar, SkeletonLines, Spinner } from "./ui/xevrion-loader-set.js";

type IssueFilter = "all" | "weak" | "reused" | "exposed" | "http" | "no2fa";

export const HealthReportView: React.FC<{
  locale: Locale;
  ciphers: VaultCipher[];
  onOpenCipher: (id: string) => void;
}> = ({ locale, ciphers, onOpenCipher }) => {
  const [hibpResults, setHibpResults] = useState<Record<string, number>>({});
  const [checkingHibp, setCheckingHibp] = useState(false);
  const [hibpCompleted, setHibpCompleted] = useState(false);
  const [hibpStatus, setHibpStatus] = useState<string | null>(null);
  const [issueFilter, setIssueFilter] = useState<IssueFilter>("all");

  const isEn = locale === "en";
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
    const without2fa: VaultCipher[] = [];
    let strongCount = 0;
    let mediumCount = 0;

    for (const c of activeLogins) {
      const pw = c.data.login?.password ?? "";
      if (pw) {
        const s = evaluatePasswordStrength(pw);
        if (s.score <= 2) {
          weak.push(c);
          if (s.score === 2) mediumCount++;
        } else {
          strongCount++;
        }
        const list = passwordCounts.get(pw) ?? [];
        list.push(c);
        passwordCounts.set(pw, list);
      }
      if (c.data.login?.uris.some((u) => isInsecureUrl(u.uri))) {
        insecureUrls.push(c);
      }
      if (!c.data.login?.totpSecret) {
        without2fa.push(c);
      }
    }

    const reused = Array.from(passwordCounts.values())
      .filter((list) => list.length > 1)
      .flat();

    return { weak, reused, insecureUrls, without2fa, strongCount, mediumCount };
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

  const exposedItems = useMemo(
    () => activeLogins.filter((c) => (hibpResults[c.id] ?? 0) > 0),
    [activeLogins, hibpResults],
  );

  const with2faCount = activeLogins.length - analysis.without2fa.length;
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

  const filteredIssues = useMemo(() => {
    if (issueFilter === "weak") return analysis.weak;
    if (issueFilter === "reused") return analysis.reused;
    if (issueFilter === "exposed") return exposedItems;
    if (issueFilter === "http") return analysis.insecureUrls;
    if (issueFilter === "no2fa") return analysis.without2fa;
    return [
      ...new Set([
        ...analysis.weak,
        ...analysis.reused,
        ...analysis.insecureUrls,
        ...exposedItems,
      ]),
    ];
  }, [issueFilter, analysis, exposedItems]);

  const exportAuditCsv = () => {
    const header = "name,username,weak,reused,insecure_http,has_2fa,hibp_breaches";
    const rows = activeLogins.map((item) => {
      const cols = [
        `"${item.data.name.replace(/"/g, '""')}"`,
        `"${(item.data.login?.username ?? "").replace(/"/g, '""')}"`,
        analysis.weak.includes(item) ? "yes" : "no",
        analysis.reused.includes(item) ? "yes" : "no",
        analysis.insecureUrls.includes(item) ? "yes" : "no",
        item.data.login?.totpSecret ? "yes" : "no",
        String(hibpResults[item.id] ?? 0),
      ];
      return cols.join(",");
    });
    const blob = new Blob([[header, ...rows].join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "klaveo-security-audit.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  const strongPct =
    activeLogins.length > 0 ? Math.round((analysis.strongCount / activeLogins.length) * 100) : 100;
  const weakPct = Math.max(0, 100 - strongPct);

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-5 p-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-[18px] font-semibold tracking-tight text-text">{t("health.title")}</h2>
          <p className="mt-0.5 text-caption">{t("health.subtitle", { count: activeLogins.length })}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={exportAuditCsv} variant="secondary" size="compact" disabled={activeLogins.length === 0}>
            <Download className="h-3.5 w-3.5" strokeWidth={1.6} />
            {isEn ? "Export audit CSV" : "Exportar auditoría CSV"}
          </Button>
          <Button onClick={runHibpCheck} loading={checkingHibp} size="compact">
            <ShieldAlert className="h-3.5 w-3.5" strokeWidth={1.6} />
            {t("health.checkHibp")}
          </Button>
        </div>
      </header>

      {(checkingHibp || hibpCompleted) && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-panel border border-border bg-surface px-4 py-3">
          <div className="flex items-center gap-3.5">
            <Spinner
              done={hibpCompleted && !checkingHibp}
              label={isEn ? "Checking breaches" : "Comprobando brechas"}
              doneLabel={isEn ? "Check finished" : "Comprobación finalizada"}
            />
            <SkeletonLines
              done={hibpCompleted && !checkingHibp}
              title={
                isEn
                  ? `HIBP k-anonymity (${activeLogins.length})`
                  : `HIBP k-anónimo (${activeLogins.length})`
              }
              detail={
                exposedItems.length === 0
                  ? isEn
                    ? "No exposed passwords"
                    : "Sin contraseñas expuestas"
                  : t("health.badgeExposed", { count: exposedItems.length })
              }
              className="w-56"
            />
          </div>
          <IndeterminateBar done={hibpCompleted && !checkingHibp} className="w-36" />
        </div>
      )}

      {hibpStatus && <Banner variant="info">{hibpStatus}</Banner>}

      {/* Resumen principal de puntuacion y distribucion de fortaleza */}
      <div className="grid grid-cols-1 lg:grid-cols-[1.2fr_1fr] gap-4">
        <div className="flex flex-wrap items-center gap-6 rounded-panel border border-border bg-surface p-5">
          <ScoreGauge score={securityScore} label={t("auth2fa.scoreTitle")} size={112} />
          <div className="flex flex-1 min-w-[200px] flex-col gap-2">
            <h3 className="text-[15px] font-semibold text-text">{t("auth2fa.scoreTitle")}</h3>
            <p className="text-caption">
              {isEn
                ? "Zero-knowledge local evaluation across all active credentials."
                : "Evaluación local zero-knowledge sobre todas tus credenciales activas."}
            </p>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <Badge variant={twoFaCoverage >= 70 ? "primary" : "warning"}>
                {t("auth2fa.score2faCoverage")}: {twoFaCoverage}%
              </Badge>
              <Badge variant={analysis.weak.length === 0 ? "primary" : "danger"}>
                {t("health.weak")}: {analysis.weak.length}
              </Badge>
              <Badge variant={analysis.reused.length === 0 ? "primary" : "danger"}>
                {t("health.reused")}: {analysis.reused.length}
              </Badge>
            </div>
          </div>
        </div>

        <div className="flex flex-col justify-between gap-4 rounded-panel border border-border bg-surface p-5">
          <div>
            <div className="text-[13px] font-semibold text-text">
              {isEn ? "Password Strength Distribution" : "Distribución de fortaleza"}
            </div>
            <p className="mt-0.5 text-caption">
              {isEn
                ? `${analysis.strongCount} strong vs ${analysis.weak.length} weak credentials`
                : `${analysis.strongCount} fuertes frente a ${analysis.weak.length} débiles`}
            </p>
          </div>

          <div className="flex flex-col gap-2">
            <div className="flex h-3 w-full overflow-hidden rounded-pill bg-raised border border-border">
              <div
                className="h-full bg-primary transition-all duration-300"
                style={{ width: `${strongPct}%` }}
                title={`${strongPct}%`}
              />
              <div
                className="h-full bg-danger transition-all duration-300"
                style={{ width: `${weakPct}%` }}
                title={`${weakPct}%`}
              />
            </div>
            <div className="flex items-center justify-between text-[12px] text-muted">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-primary" />
                {isEn ? "Strong" : "Fuertes"}: {strongPct}%
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-danger" />
                {isEn ? "Weak / Review" : "Débiles"}: {weakPct}%
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Tarjetas KPI interactivas (actuan como filtros directos de la tabla) */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        {(
          [
            {
              id: "weak" as const,
              label: t("health.weak"),
              count: analysis.weak.length,
              icon: AlertTriangle,
              danger: analysis.weak.length > 0,
            },
            {
              id: "reused" as const,
              label: t("health.reused"),
              count: analysis.reused.length,
              icon: KeyRound,
              danger: analysis.reused.length > 0,
            },
            {
              id: "exposed" as const,
              label: t("health.exposed"),
              count: exposedItems.length,
              icon: ShieldAlert,
              danger: exposedItems.length > 0,
            },
            {
              id: "http" as const,
              label: t("health.insecureUrls"),
              count: analysis.insecureUrls.length,
              icon: Globe,
              danger: analysis.insecureUrls.length > 0,
            },
            {
              id: "no2fa" as const,
              label: isEn ? "Without 2FA" : "Sin 2FA",
              count: analysis.without2fa.length,
              icon: Smartphone,
              danger: analysis.without2fa.length > 0,
            },
          ] as const
        ).map((card) => {
          const Icon = card.icon;
          const active = issueFilter === card.id;
          return (
            <button
              key={card.id}
              type="button"
              onClick={() => setIssueFilter(active ? "all" : card.id)}
              className={`flex flex-col gap-2 rounded-panel border p-4 text-left transition-colors cursor-pointer ${
                active
                  ? "border-primary bg-raised"
                  : "border-border bg-surface hover:bg-raised/60"
              }`}
            >
              <div className="flex items-center justify-between text-muted">
                <span className="truncate text-[12px] font-medium">{card.label}</span>
                <Icon className="h-4 w-4 shrink-0 text-accent" strokeWidth={1.6} />
              </div>
              <div className="flex items-baseline justify-between">
                <span className="text-[22px] font-semibold text-text text-secret">
                  {card.count}
                </span>
                <Badge variant={card.danger ? "danger" : "primary"}>
                  {card.danger ? t("health.review") : t("health.ok")}
                </Badge>
              </div>
            </button>
          );
        })}
      </div>

      {/* Tabla plana de acciones de mejora filtrable */}
      <section className="rounded-panel border border-border bg-surface overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
          <div className="flex items-center gap-2">
            <h3 className="text-[14px] font-semibold text-text">{t("health.improvementsTitle")}</h3>
            <Badge variant="neutral">{filteredIssues.length}</Badge>
          </div>
          {issueFilter !== "all" && (
            <button
              type="button"
              onClick={() => setIssueFilter("all")}
              className="text-[12px] text-accent hover:underline cursor-pointer"
            >
              {isEn ? "Show all issues" : "Mostrar todos los avisos"}
            </button>
          )}
        </div>

        <div className="divide-y divide-border">
          {filteredIssues.length === 0 ? (
            <div className="flex items-center gap-2.5 px-5 py-8 text-[13px] text-accent">
              <ShieldCheck className="h-5 w-5" strokeWidth={1.6} />
              {t("health.allGood")}
            </div>
          ) : (
            filteredIssues.map((item) => (
              <div
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-[13px] hover:bg-raised/50"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <BitwardenCipherAvatar
                    name={item.data.name}
                    type={item.type}
                    uri={item.data.login?.uris[0]?.uri}
                    size="sm"
                  />
                  <div className="min-w-0">
                    <div className="truncate font-medium text-text">{item.data.name}</div>
                    <div className="truncate text-caption">{item.data.login?.username}</div>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {analysis.weak.includes(item) && (
                    <Badge variant="warning">{t("health.badgeWeak")}</Badge>
                  )}
                  {analysis.reused.includes(item) && (
                    <Badge variant="danger">{t("health.badgeReused")}</Badge>
                  )}
                  {analysis.insecureUrls.includes(item) && <Badge variant="warning">HTTP</Badge>}
                  {!item.data.login?.totpSecret && (
                    <Badge variant="neutral">{isEn ? "No 2FA" : "Sin 2FA"}</Badge>
                  )}
                  {(hibpResults[item.id] ?? 0) > 0 && (
                    <Badge variant="danger">
                      {t("health.badgeExposed", { count: hibpResults[item.id]! })}
                    </Badge>
                  )}
                  <Button size="compact" variant="secondary" onClick={() => onOpenCipher(item.id)}>
                    {t("common.open")}
                  </Button>
                </div>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
};
