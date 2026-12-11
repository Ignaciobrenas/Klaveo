// Boveda principal en tres columnas con bordes redondeados, temas claro/oscuro e i18n completo (es/en)
import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Check,
  Clock,
  Copy,
  CopyPlus,
  CreditCard,
  ExternalLink,
  FileText,
  Folder,
  FolderPlus,
  Globe,
  History,
  KeyRound,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  ShieldCheck,
  Sparkles,
  Star,
  Trash2,
  User,
} from "lucide-react";
import {
  evaluatePasswordStrength,
  generatePassphrase,
  generatePassword,
  generateTotpWithNext,
} from "@klaveo/crypto";
import { type CipherType, type DecryptedCipherData, isInsecureUrl, type Locale, translate } from "@klaveo/shared";
import {
  AnimatedPage,
  AnimatedPadlock,
  BitwardenCipherAvatar,
  Button,
  Dialog,
  EmptyState,
  Input,
  PasswordField,
  SecretText,
  Select,
  SpotlightCard,
  Textarea,
  TotpRing,
  VaultSafeDial,
} from "@klaveo/ui";
import type { VaultCipher, VaultFolder } from "../state/vaultStore.js";

export interface VaultWorkspaceProps {
  locale: Locale;
  folders: VaultFolder[];
  ciphers: VaultCipher[];
  selectedId: string | null;
  privacyMode?: boolean;
  compactDensity?: boolean;
  onSelectId: (id: string | null) => void;
  onSaveCipher: (cipher: VaultCipher) => void;
  onTrashCipher: (id: string) => void;
  onRestoreCipher: (id: string) => void;
  onDeletePermanent: (id: string) => void;
  onEmptyTrash?: () => void;
  onCreateFolder: (name: string) => void;
  onCopySecret: (label: string, value: string) => void;
  onOpenCommandPalette: () => void;
}

type FilterKey =
  | "all"
  | "favorites"
  | "recent"
  | "trash"
  | `type:${CipherType}`
  | `folder:${string}`;
type SecurityChip = "all" | "2fa" | "weak" | "http";

export const VaultWorkspace: React.FC<VaultWorkspaceProps> = ({
  locale,
  folders,
  ciphers,
  selectedId,
  privacyMode = false,
  compactDensity = false,
  onSelectId,
  onSaveCipher,
  onTrashCipher,
  onRestoreCipher,
  onDeletePermanent,
  onEmptyTrash,
  onCreateFolder,
  onCopySecret,
  onOpenCommandPalette,
}) => {
  const [filter, setFilter] = useState<FilterKey>("all");
  const [securityChip, setSecurityChip] = useState<SecurityChip>("all");
  const [copiedRowId, setCopiedRowId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [editingCipher, setEditingCipher] = useState<VaultCipher | null>(null);
  const [folderDialogOpen, setFolderDialogOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [totpState, setTotpState] = useState<{
    code: string;
    nextCode: string;
    remaining: number;
    period: number;
  } | null>(null);

  const t = (key: Parameters<typeof translate>[1], params?: Record<string, string | number>) =>
    translate(locale, key, params);

  const filteredCiphers = useMemo(() => {
    const q = query.trim().toLowerCase();
    return ciphers
      .filter((c) => {
        if (filter === "trash") return Boolean(c.deletedAt);
        if (c.deletedAt) return false;
        if (filter === "favorites") return c.favorite;
        if (filter.startsWith("type:")) {
          return c.type === filter.slice(5);
        }
        if (filter.startsWith("folder:")) {
          return c.folderId === filter.slice(7);
        }
        return true;
      })
      .filter((c) => {
        if (securityChip === "2fa") return Boolean(c.data.login?.totpSecret);
        if (securityChip === "weak") {
          return Boolean(
            c.data.login?.password && evaluatePasswordStrength(c.data.login.password).score <= 2,
          );
        }
        if (securityChip === "http") {
          return Boolean(c.data.login?.uris.some((u) => isInsecureUrl(u.uri)));
        }
        return true;
      })
      .filter((c) => {
        if (!q) return true;
        return (
          c.data.name.toLowerCase().includes(q) ||
          (c.data.login?.username.toLowerCase().includes(q) ?? false) ||
          (c.data.login?.uris.some((u) => u.uri.toLowerCase().includes(q)) ?? false) ||
          c.data.notes.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (filter === "recent") return b.updatedAt.localeCompare(a.updatedAt);
        if (a.favorite !== b.favorite) return a.favorite ? -1 : 1;
        return a.data.name.localeCompare(b.data.name);
      });
  }, [ciphers, filter, securityChip, query]);

  const trashedCount = useMemo(() => ciphers.filter((c) => Boolean(c.deletedAt)).length, [ciphers]);

  const activeCipher = ciphers.find((c) => c.id === selectedId) ?? filteredCiphers[0] ?? null;

  useEffect(() => {
    const secret = activeCipher?.data.login?.totpSecret;
    if (!secret) {
      setTotpState(null);
      return;
    }
    let mounted = true;
    const refresh = async () => {
      try {
        const res = await generateTotpWithNext({ secret });
        if (mounted) {
          setTotpState({
            code: res.code,
            nextCode: res.nextCode,
            remaining: res.remainingSeconds,
            period: res.period,
          });
        }
      } catch {
        if (mounted) setTotpState(null);
      }
    };
    void refresh();
    const timer = window.setInterval(() => void refresh(), 1000);
    return () => {
      mounted = false;
      window.clearInterval(timer);
    };
  }, [activeCipher?.id, activeCipher?.data.login?.totpSecret]);

  const openNewCipher = () => {
    const folderId = filter.startsWith("folder:") ? filter.slice(7) : null;
    setEditingCipher({
      id: crypto.randomUUID(),
      type: "login",
      folderId,
      orgId: null,
      favorite: false,
      deletedAt: null,
      revision: 1,
      updatedAt: new Date().toISOString(),
      data: {
        name: "",
        notes: "",
        customFields: [],
        login: { username: "", password: "", uris: [{ uri: "", match: "domain" }] },
      },
    });
  };

  return (
    <div className="grid h-full grid-cols-1 lg:grid-cols-[216px_310px_1fr] overflow-hidden">
      {/* Columna 1: Filtros y carpetas estilo Bitwarden */}
      <aside className="flex flex-col border-b lg:border-b-0 lg:border-r border-border bg-surface p-3 overflow-y-auto">
        <div className="flex flex-col gap-1">
          {[
            {
              key: "all" as const,
              label: t("vault.all"),
              icon: KeyRound,
              count: ciphers.filter((c) => !c.deletedAt).length,
            },
            {
              key: "favorites" as const,
              label: t("vault.favorites"),
              icon: Star,
              count: ciphers.filter((c) => !c.deletedAt && c.favorite).length,
            },
            {
              key: "recent" as const,
              label: t("vault.recent"),
              icon: Clock,
              count: ciphers.filter((c) => !c.deletedAt).length,
            },
          ].map((item) => {
            const Icon = item.icon;
            const active = filter === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setFilter(item.key)}
                className={`flex h-9 items-center justify-between gap-2 rounded-control px-3 text-[13px] transition-colors cursor-pointer ${
                  active ? "bg-raised text-text font-medium" : "text-muted hover:bg-raised/60 hover:text-text"
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon className="h-4 w-4 shrink-0" strokeWidth={1.5} />
                  <span className="truncate">{item.label}</span>
                </span>
                <span className="text-[11px] font-mono text-muted">{item.count}</span>
              </button>
            );
          })}
        </div>

        <div className="mt-5 px-3 text-[12px] font-medium text-muted">
          {t("vault.itemType")}
        </div>
        <div className="mt-1 flex flex-col gap-0.5">
          {(
            [
              { type: "login" as const, label: t("vault.typeLogin"), icon: KeyRound },
              { type: "card" as const, label: t("vault.typeCard"), icon: CreditCard },
              { type: "identity" as const, label: t("vault.typeIdentity"), icon: User },
              { type: "note" as const, label: t("vault.typeNote"), icon: FileText },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const key: FilterKey = `type:${item.type}`;
            const active = filter === key;
            const count = ciphers.filter((c) => !c.deletedAt && c.type === item.type).length;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={`flex h-8 items-center justify-between gap-2 rounded-control px-3 text-[12.5px] transition-colors cursor-pointer ${
                  active ? "bg-raised text-text font-medium" : "text-muted hover:bg-raised/60 hover:text-text"
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />
                  <span className="truncate">{item.label}</span>
                </span>
                <span className="text-[11px] font-mono text-muted">{count}</span>
              </button>
            );
          })}
        </div>

        <div className="mt-5 flex items-center justify-between px-3">
          <span className="text-[12px] font-medium text-muted">{t("vault.folders")}</span>
          <button
            type="button"
            onClick={() => setFolderDialogOpen(true)}
            aria-label={t("vault.newFolder")}
            className="flex h-7 w-7 items-center justify-center rounded-control text-muted hover:bg-raised hover:text-text cursor-pointer"
          >
            <FolderPlus className="h-3.5 w-3.5" strokeWidth={1.5} />
          </button>
        </div>

        <div className="mt-1 flex flex-col gap-1">
          {folders.map((folder) => {
            const key: FilterKey = `folder:${folder.id}`;
            const active = filter === key;
            return (
              <button
                key={folder.id}
                type="button"
                onClick={() => setFilter(key)}
                className={`flex h-9 items-center gap-2.5 rounded-control px-3 text-[13px] transition-colors cursor-pointer ${
                  active ? "bg-raised text-text font-medium" : "text-muted hover:bg-raised/60 hover:text-text"
                }`}
              >
                <Folder className="h-4 w-4 shrink-0" strokeWidth={1.5} />
                <span className="truncate">{folder.name}</span>
              </button>
            );
          })}
        </div>

        <div className="mt-auto pt-4 border-t border-border">
          <button
            type="button"
            onClick={() => setFilter("trash")}
            className={`flex h-9 w-full items-center gap-2.5 rounded-control px-3 text-[13px] transition-colors cursor-pointer ${
              filter === "trash"
                ? "bg-raised text-text font-medium"
                : "text-muted hover:bg-raised/60 hover:text-text"
            }`}
          >
            <Trash2 className="h-4 w-4 shrink-0" strokeWidth={1.5} />
            <span>{t("vault.trash")}</span>
          </button>
        </div>
      </aside>

      {/* Columna 2: Buscador y lista de elementos */}
      <section className="flex flex-col border-b lg:border-b-0 lg:border-r border-border bg-bg overflow-hidden">
        <div className="flex flex-col gap-2 border-b border-border p-3">
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
                strokeWidth={1.5}
              />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t("vault.searchPlaceholder")}
                className="h-9 w-full rounded-control border border-border bg-surface pl-9 pr-3 text-[13px] text-text placeholder:text-muted focus:border-accent"
              />
            </div>
            <button
              type="button"
              onClick={onOpenCommandPalette}
              title="Ctrl+K"
              className="hidden sm:inline-flex h-9 items-center rounded-control border border-border bg-surface px-2.5 text-[11px] text-muted hover:text-text text-secret cursor-pointer"
            >
              Ctrl+K
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <div className="flex flex-wrap items-center gap-1">
              {(
                [
                  { id: "all", label: t("vault.all") },
                  { id: "2fa", label: "2FA" },
                  { id: "weak", label: t("health.badgeWeak") },
                  { id: "http", label: "HTTP" },
                ] as const
              ).map((chip) => (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => setSecurityChip(chip.id)}
                  className={`rounded-pill border px-2.5 py-0.5 text-[11px] font-medium transition-colors cursor-pointer ${
                    securityChip === chip.id
                      ? "border-accent bg-accent/15 text-accent"
                      : "border-border bg-surface text-muted hover:text-text"
                  }`}
                >
                  {chip.label}
                </button>
              ))}
            </div>
            {filter === "trash" && trashedCount > 0 && onEmptyTrash && (
              <button
                type="button"
                onClick={onEmptyTrash}
                className="inline-flex items-center gap-1 rounded-pill border border-danger/40 bg-danger/10 px-2.5 py-0.5 text-[11px] font-medium text-danger hover:bg-danger/20 cursor-pointer"
              >
                <Trash2 className="h-3 w-3" strokeWidth={1.5} />
                {locale === "en" ? `Empty (${trashedCount})` : `Vaciar (${trashedCount})`}
              </button>
            )}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-2 flex flex-col gap-1">
          {filteredCiphers.length === 0 ? (
            <div className="p-2">
              <EmptyState
                icon={<KeyRound className="h-5 w-5" strokeWidth={1.5} />}
                title={t("vault.emptyTitle")}
                description={t("vault.emptyFolder")}
                action={
                  <Button size="compact" onClick={openNewCipher}>
                    <Plus className="h-4 w-4" strokeWidth={1.5} />
                    {t("vault.newItem")}
                  </Button>
                }
              />
            </div>
          ) : (
            filteredCiphers.map((item) => {
              const selected = activeCipher?.id === item.id;
              return (
                <div
                  key={item.id}
                  onClick={() => onSelectId(item.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onSelectId(item.id);
                    }
                  }}
                  className={`relative group flex w-full items-center gap-3 rounded-card border px-3 ${
                    compactDensity ? "py-1.5" : "py-2.5"
                  } text-left transition-all duration-150 cursor-pointer ${
                    selected
                      ? "bg-raised border-accent/50 shadow-sm before:absolute before:left-0 before:top-2 before:bottom-2 before:w-[3px] before:rounded-r-full before:bg-accent"
                      : "border-transparent hover:bg-surface hover:border-border"
                  }`}
                >
                  <BitwardenCipherAvatar
                    name={item.data.name}
                    type={item.type}
                    uri={item.data.login?.uris[0]?.uri}
                    size="sm"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`truncate text-[13px] font-medium text-text transition-all ${
                          privacyMode ? "blur-[5px] hover:blur-none select-none" : ""
                        }`}
                      >
                        {item.data.name}
                      </span>
                      {item.favorite && (
                        <Star
                          className="h-3.5 w-3.5 shrink-0 fill-accent text-accent"
                          strokeWidth={1.5}
                        />
                      )}
                      {item.data.login?.totpSecret && (
                        <span
                          title="2FA TOTP"
                          className="inline-flex items-center gap-0.5 rounded-pill border border-accent/40 bg-accent/15 px-1.5 py-0 text-[10px] font-medium text-accent shrink-0"
                        >
                          <ShieldCheck className="h-2.5 w-2.5" strokeWidth={1.75} />
                          2FA
                        </span>
                      )}
                      {item.data.login?.password &&
                        evaluatePasswordStrength(item.data.login.password).score <= 2 && (
                          <span
                            title={t("health.badgeWeak")}
                            className="inline-flex items-center text-warning shrink-0"
                          >
                            <AlertTriangle className="h-3 w-3" strokeWidth={1.75} />
                          </span>
                        )}
                      {item.data.login?.uris.some((u) => isInsecureUrl(u.uri)) && (
                        <span
                          title={t("health.insecureUrls")}
                          className="inline-flex items-center text-danger shrink-0"
                        >
                          <Globe className="h-3 w-3" strokeWidth={1.75} />
                        </span>
                      )}
                    </div>
                    <div
                      className={`truncate text-caption transition-all ${
                        privacyMode ? "blur-[5px] hover:blur-none select-none" : ""
                      }`}
                    >
                      {item.data.login?.username ||
                        item.data.card?.brand ||
                        item.data.identity?.email ||
                        t("vault.typeNote")}
                    </div>
                  </div>
                  {item.type === "login" && item.data.login?.password && (
                    <button
                      type="button"
                      title={t("vault.copyPassword")}
                      aria-label={t("vault.copyPassword")}
                      onClick={(e) => {
                        e.stopPropagation();
                        onCopySecret(t("vault.password"), item.data.login!.password);
                        setCopiedRowId(item.id);
                        window.setTimeout(
                          () => setCopiedRowId((prev) => (prev === item.id ? null : prev)),
                          1500,
                        );
                      }}
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-control border border-border bg-bg transition-all cursor-pointer ${
                        copiedRowId === item.id
                          ? "opacity-100 border-accent text-accent"
                          : "opacity-0 group-hover:opacity-100 focus:opacity-100 text-muted hover:text-accent"
                      }`}
                    >
                      {copiedRowId === item.id ? (
                        <Check className="h-3.5 w-3.5" strokeWidth={2} />
                      ) : (
                        <Copy className="h-3.5 w-3.5" strokeWidth={1.5} />
                      )}
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>

        <div className="border-t border-border bg-surface p-3">
          <Button onClick={openNewCipher} className="w-full" size="compact">
            <Plus className="h-4 w-4" strokeWidth={1.5} />
            {t("vault.newItem")}
          </Button>
        </div>
      </section>

      {/* Columna 3: Detalle del elemento */}
      <section className="flex flex-col overflow-y-auto bg-bg p-6">
        {!activeCipher ? (
          <EmptyState
            icon={<VaultSafeDial state="unlocked" size={56} />}
            title={t("vault.selectItemTitle")}
            description={t("vault.selectItemDesc")}
          />
        ) : (
          <AnimatedPage
            pageKey={activeCipher.id}
            className="mx-auto w-full max-w-2xl"
          >
            <SpotlightCard className="flex flex-col gap-5 p-6">
            <header className="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-4">
              <div className="flex items-center gap-3">
                <BitwardenCipherAvatar
                  name={activeCipher.data.name}
                  type={activeCipher.type}
                  uri={activeCipher.data.login?.uris[0]?.uri}
                  size="md"
                />
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-title text-text">{activeCipher.data.name}</h2>
                    <span
                      title="AES-256-GCM"
                      className="inline-flex items-center gap-1 rounded-pill border border-border bg-bg px-2 py-0.5 text-[10px] font-mono text-accent"
                    >
                      <AnimatedPadlock locked={false} size={12} />
                      AES-256
                    </span>
                  </div>
                  <p className="text-caption">
                    {activeCipher.data.login?.uris[0]?.uri ||
                      (activeCipher.type === "card"
                        ? t("vault.typeCard")
                        : activeCipher.type === "identity"
                          ? t("vault.typeIdentity")
                          : t("vault.typeNote"))}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {activeCipher.deletedAt ? (
                  <>
                    <Button
                      size="compact"
                      variant="secondary"
                      onClick={() => onRestoreCipher(activeCipher.id)}
                    >
                      <RotateCcw className="h-4 w-4" strokeWidth={1.5} />
                      {t("vault.restore")}
                    </Button>
                    <Button
                      size="compact"
                      variant="danger"
                      onClick={() => onDeletePermanent(activeCipher.id)}
                    >
                      <Trash2 className="h-4 w-4" strokeWidth={1.5} />
                      {t("common.delete")}
                    </Button>
                  </>
                ) : (
                  <>
                    <Button
                      size="compact"
                      variant="secondary"
                      onClick={() => {
                        const clone = structuredClone(activeCipher);
                        clone.id = crypto.randomUUID();
                        clone.revision = 1;
                        clone.updatedAt = new Date().toISOString();
                        clone.data.name = `${clone.data.name} (${locale === "en" ? "copy" : "copia"})`;
                        onSaveCipher(clone);
                      }}
                      title={locale === "en" ? "Duplicate item" : "Duplicar elemento"}
                    >
                      <CopyPlus className="h-4 w-4" strokeWidth={1.5} />
                    </Button>
                    <Button
                      size="compact"
                      variant="secondary"
                      onClick={() => setEditingCipher(structuredClone(activeCipher))}
                    >
                      <Pencil className="h-4 w-4" strokeWidth={1.5} />
                      {t("common.edit")}
                    </Button>
                    <Button
                      size="compact"
                      variant="danger"
                      onClick={() => onTrashCipher(activeCipher.id)}
                    >
                      <Trash2 className="h-4 w-4" strokeWidth={1.5} />
                      {t("vault.trash")}
                    </Button>
                  </>
                )}
              </div>
            </header>

            {activeCipher.type === "login" && activeCipher.data.login && (
              <div className="flex flex-col gap-3">
                {activeCipher.data.login.username && (
                  <SecretText
                    label={t("vault.username")}
                    value={activeCipher.data.login.username}
                    maskedByDefault={false}
                    allowReveal={false}
                    locale={locale}
                    onCopy={(v) => onCopySecret(t("vault.username"), v)}
                  />
                )}
                {activeCipher.data.login.password && (
                  <SecretText
                    label={t("vault.password")}
                    value={activeCipher.data.login.password}
                    maskedByDefault
                    locale={locale}
                    onCopy={(v) => onCopySecret(t("vault.password"), v)}
                  />
                )}
                {totpState && (
                  <div className="flex items-center justify-between rounded-card border border-border bg-bg px-4 py-3">
                    <div>
                      <div className="text-caption">{t("vault.totpLabel")}</div>
                      <div className="mt-0.5 flex items-baseline gap-2.5">
                        <span className="text-[22px] font-semibold tracking-widest text-accent text-secret">
                          {totpState.code.slice(0, 3)} {totpState.code.slice(3)}
                        </span>
                        <span className="text-[11px] text-muted text-secret">
                          {t("auth2fa.nextCode", {
                            code: `${totpState.nextCode.slice(0, 3)} ${totpState.nextCode.slice(3)}`,
                          })}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <TotpRing
                        remainingSeconds={totpState.remaining}
                        period={totpState.period}
                        size={40}
                      />
                      <Button
                        size="compact"
                        variant="secondary"
                        onClick={() => onCopySecret("TOTP", totpState.code)}
                      >
                        <Copy className="h-4 w-4" strokeWidth={1.5} />
                        {t("common.copy")}
                      </Button>
                    </div>
                  </div>
                )}

                {activeCipher.data.login.uris.length > 0 && (
                  <div className="flex flex-col gap-2 rounded-card border border-border bg-bg p-3.5">
                    <div className="text-caption">{t("vault.websites")}</div>
                    {activeCipher.data.login.uris.map((u, idx) => (
                      <div key={idx} className="flex items-center justify-between gap-2 text-[13px]">
                        <span className="inline-flex items-center gap-2 truncate text-text">
                          <Globe className="h-4 w-4 text-muted shrink-0" strokeWidth={1.5} />
                          <span className="truncate">{u.uri}</span>
                        </span>
                        <a
                          href={u.uri.startsWith("http") ? u.uri : `https://${u.uri}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-accent hover:underline shrink-0"
                        >
                          {t("common.open")}
                          <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.5} />
                        </a>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {activeCipher.type === "card" && activeCipher.data.card && (
              <div className="flex flex-col gap-3">
                <SecretText
                  label={t("vault.cardHolder")}
                  value={activeCipher.data.card.cardholderName}
                  maskedByDefault={false}
                  allowReveal={false}
                  locale={locale}
                  onCopy={(v) => onCopySecret(t("vault.cardHolder"), v)}
                />
                <SecretText
                  label={t("vault.cardNumber")}
                  value={activeCipher.data.card.number}
                  maskedByDefault
                  locale={locale}
                  onCopy={(v) => onCopySecret(t("vault.cardNumber"), v)}
                />
                <div className="grid grid-cols-2 gap-3">
                  <SecretText
                    label={t("vault.cardExp")}
                    value={`${activeCipher.data.card.expMonth}/${activeCipher.data.card.expYear}`}
                    maskedByDefault={false}
                    allowReveal={false}
                    locale={locale}
                    onCopy={(v) => onCopySecret(t("vault.cardExp"), v)}
                  />
                  <SecretText
                    label={t("vault.cardCvv")}
                    value={activeCipher.data.card.code}
                    maskedByDefault
                    locale={locale}
                    onCopy={(v) => onCopySecret(t("vault.cardCvv"), v)}
                  />
                </div>
              </div>
            )}

            {activeCipher.type === "identity" && activeCipher.data.identity && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-card border border-border bg-bg p-4 text-[13px]">
                <div>
                  <span className="text-caption">{t("vault.name")}</span>
                  <div>
                    {activeCipher.data.identity.firstName} {activeCipher.data.identity.lastName}
                  </div>
                </div>
                <div>
                  <span className="text-caption">{t("vault.company")}</span>
                  <div>{activeCipher.data.identity.company || "-"}</div>
                </div>
                <div>
                  <span className="text-caption">{t("auth.email")}</span>
                  <div>{activeCipher.data.identity.email || "-"}</div>
                </div>
                <div>
                  <span className="text-caption">{t("vault.phone")}</span>
                  <div>{activeCipher.data.identity.phone || "-"}</div>
                </div>
              </div>
            )}

            {activeCipher.data.customFields.length > 0 && (
              <div className="flex flex-col gap-2">
                <div className="text-[13px] font-medium text-text">{t("vault.customFields")}</div>
                {activeCipher.data.customFields.map((field, idx) => (
                  <SecretText
                    key={idx}
                    label={field.name}
                    value={field.value}
                    maskedByDefault={field.type === "hidden"}
                    locale={locale}
                    onCopy={(v) => onCopySecret(field.name, v)}
                  />
                ))}
              </div>
            )}

            {activeCipher.data.notes && (
              <div className="rounded-card border border-border bg-bg p-4">
                <div className="text-caption mb-1.5">{t("vault.notes")}</div>
                <pre className="whitespace-pre-wrap font-sans text-[13px] text-text">
                  {activeCipher.data.notes}
                </pre>
              </div>
            )}

            {/* Historial de contraseñas */}
            {activeCipher.type === "login" &&
              (activeCipher.data.login?.passwordHistory?.length ?? 0) > 0 && (
                <div className="rounded-card border border-border bg-bg p-4 flex flex-col gap-2">
                  <div className="inline-flex items-center gap-2 text-[12px] font-medium text-muted">
                    <History className="h-3.5 w-3.5" strokeWidth={1.5} />
                    {t("vault.passwordHistory")} ({activeCipher.data.login!.passwordHistory!.length})
                  </div>
                  <div className="flex flex-col gap-1.5">
                    {activeCipher.data.login!.passwordHistory!.slice(0, 5).map((entry, idx) => (
                      <SecretText
                        key={idx}
                        label={t("vault.changedAt", {
                          date: new Date(entry.changedAt).toLocaleString(
                            locale === "en" ? "en-US" : "es-ES",
                          ),
                        })}
                        value={entry.password}
                        maskedByDefault
                        locale={locale}
                        onCopy={(v) => onCopySecret(t("vault.password"), v)}
                      />
                    ))}
                  </div>
                </div>
              )}

            <footer className="text-caption pt-2 border-t border-border">
              {t("vault.updatedAt", {
                date: new Date(activeCipher.updatedAt).toLocaleString(locale === "en" ? "en-US" : "es-ES"),
                rev: activeCipher.revision,
              })}
            </footer>
            </SpotlightCard>
          </AnimatedPage>
        )}
      </section>

      <CipherEditorDialog
        locale={locale}
        cipher={editingCipher}
        folders={folders}
        onClose={() => setEditingCipher(null)}
        onSave={(updated) => {
          // Archivar automaticamente la contraseña anterior en el historial si fue modificada
          const prev = ciphers.find((c) => c.id === updated.id);
          let nextData = updated.data;
          if (
            prev?.data.login?.password &&
            updated.data.login?.password &&
            prev.data.login.password !== updated.data.login.password
          ) {
            const history = [
              { password: prev.data.login.password, changedAt: new Date().toISOString() },
              ...(prev.data.login.passwordHistory ?? []),
            ].slice(0, 10);
            nextData = {
              ...updated.data,
              login: {
                ...updated.data.login,
                passwordUpdatedAt: new Date().toISOString(),
                passwordHistory: history,
              },
            };
          }
          onSaveCipher({
            ...updated,
            data: nextData,
            revision: updated.revision + 1,
            updatedAt: new Date().toISOString(),
          });
          setEditingCipher(null);
        }}
      />

      <Dialog
        open={folderDialogOpen}
        onOpenChange={setFolderDialogOpen}
        title={t("vault.newFolder")}
        description={t("vault.newFolderDesc")}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (newFolderName.trim()) {
              onCreateFolder(newFolderName.trim());
              setNewFolderName("");
              setFolderDialogOpen(false);
            }
          }}
          className="flex flex-col gap-4"
        >
          <Input
            label={t("vault.folderName")}
            value={newFolderName}
            onChange={(e) => setNewFolderName(e.target.value)}
            required
          />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setFolderDialogOpen(false)}>
              {t("common.cancel")}
            </Button>
            <Button type="submit">{t("vault.createFolder")}</Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
};

const CipherEditorDialog: React.FC<{
  locale: Locale;
  cipher: VaultCipher | null;
  folders: VaultFolder[];
  onClose: () => void;
  onSave: (cipher: VaultCipher) => void;
}> = ({ locale, cipher, folders, onClose, onSave }) => {
  const [draft, setDraft] = useState<VaultCipher | null>(cipher);
  const t = (key: Parameters<typeof translate>[1], params?: Record<string, string | number>) =>
    translate(locale, key, params);

  useEffect(() => {
    setDraft(cipher);
  }, [cipher]);

  if (!draft) return null;

  const updateData = (patch: Partial<DecryptedCipherData>) => {
    setDraft({ ...draft, data: { ...draft.data, ...patch } });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.data.name.trim()) return;
    onSave(draft);
  };

  return (
    <Dialog
      open={Boolean(cipher)}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={draft.data.name ? t("vault.editItem", { name: draft.data.name }) : t("vault.newItem")}
      maxWidthClass="max-w-xl"
    >
      <form onSubmit={handleSubmit} className="flex max-h-[75vh] flex-col gap-4 overflow-y-auto pr-1">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Select
            label={t("vault.itemType")}
            value={draft.type}
            onChange={(e) => {
              const type = e.target.value as CipherType;
              setDraft({
                ...draft,
                type,
                data: {
                  ...draft.data,
                  login:
                    type === "login"
                      ? draft.data.login ?? { username: "", password: "", uris: [] }
                      : draft.data.login,
                  card:
                    type === "card"
                      ? draft.data.card ?? {
                          cardholderName: "",
                          brand: "Visa",
                          number: "",
                          expMonth: "",
                          expYear: "",
                          code: "",
                        }
                      : draft.data.card,
                  identity:
                    type === "identity"
                      ? draft.data.identity ?? {
                          title: "",
                          firstName: "",
                          lastName: "",
                          company: "",
                          email: "",
                          phone: "",
                          address1: "",
                          city: "",
                          postalCode: "",
                          country: "",
                          taxId: "",
                        }
                      : draft.data.identity,
                },
              });
            }}
            options={[
              { value: "login", label: t("vault.typeLogin") },
              { value: "card", label: t("vault.typeCard") },
              { value: "identity", label: t("vault.typeIdentity") },
              { value: "note", label: t("vault.typeNote") },
            ]}
          />

          <Select
            label={t("vault.folders")}
            value={draft.folderId ?? ""}
            onChange={(e) => setDraft({ ...draft, folderId: e.target.value || null })}
            options={[
              { value: "", label: t("vault.noFolder") },
              ...folders.map((f) => ({ value: f.id, label: f.name })),
            ]}
          />
        </div>

        <Input
          label={t("vault.name")}
          value={draft.data.name}
          onChange={(e) => updateData({ name: e.target.value })}
          required
        />

        {draft.type === "login" && (
          <>
            <Input
              label={t("vault.username")}
              value={draft.data.login?.username ?? ""}
              onChange={(e) =>
                updateData({
                  login: {
                    username: e.target.value,
                    password: draft.data.login?.password ?? "",
                    totpSecret: draft.data.login?.totpSecret,
                    uris: draft.data.login?.uris ?? [],
                  },
                })
              }
            />
            <div className="flex flex-col gap-1.5">
              <PasswordField
                label={t("vault.password")}
                value={draft.data.login?.password ?? ""}
                showStrength
                onGenerate={() => {
                  const pw = generatePassword({
                    length: 20,
                    uppercase: true,
                    lowercase: true,
                    digits: true,
                    symbols: true,
                  });
                  updateData({
                    login: {
                      username: draft.data.login?.username ?? "",
                      password: pw,
                      totpSecret: draft.data.login?.totpSecret,
                      uris: draft.data.login?.uris ?? [],
                    },
                  });
                }}
                onChange={(e) =>
                  updateData({
                    login: {
                      username: draft.data.login?.username ?? "",
                      password: e.target.value,
                      totpSecret: draft.data.login?.totpSecret,
                      uris: draft.data.login?.uris ?? [],
                    },
                  })
                }
              />
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    const phrase = generatePassphrase({
                      words: 5,
                      separator: "-",
                      capitalize: true,
                      includeNumber: true,
                    });
                    updateData({
                      login: {
                        username: draft.data.login?.username ?? "",
                        password: phrase,
                        totpSecret: draft.data.login?.totpSecret,
                        uris: draft.data.login?.uris ?? [],
                      },
                    });
                  }}
                  className="inline-flex items-center gap-1 text-[11px] text-accent hover:underline cursor-pointer"
                >
                  <Sparkles className="h-3 w-3" strokeWidth={1.5} />
                  {t("gen.modePassphrase")}
                </button>
              </div>
            </div>
            <Input
              label={t("vault.website")}
              value={draft.data.login?.uris[0]?.uri ?? ""}
              placeholder="https://github.com"
              onChange={(e) => {
                const restUris = (draft.data.login?.uris ?? []).slice(1);
                const nextUris = e.target.value
                  ? [{ uri: e.target.value, match: draft.data.login?.uris[0]?.match ?? ("domain" as const) }, ...restUris]
                  : restUris;
                updateData({
                  login: {
                    username: draft.data.login?.username ?? "",
                    password: draft.data.login?.password ?? "",
                    totpSecret: draft.data.login?.totpSecret,
                    uris: nextUris,
                  },
                });
              }}
            />
            <Input
              label={t("vault.totpSecret")}
              value={draft.data.login?.totpSecret ?? ""}
              placeholder="JBSWY3DPEHPK3PXP"
              onChange={(e) =>
                updateData({
                  login: {
                    username: draft.data.login?.username ?? "",
                    password: draft.data.login?.password ?? "",
                    totpSecret: e.target.value.trim() || undefined,
                    uris: draft.data.login?.uris ?? [],
                  },
                })
              }
            />
          </>
        )}

        {draft.type === "card" && draft.data.card && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label={t("vault.cardHolder")}
              value={draft.data.card.cardholderName}
              onChange={(e) =>
                updateData({ card: { ...draft.data.card!, cardholderName: e.target.value } })
              }
            />
            <Input
              label={t("vault.cardNumber")}
              value={draft.data.card.number}
              onChange={(e) =>
                updateData({ card: { ...draft.data.card!, number: e.target.value } })
              }
            />
            <Input
              label={t("vault.cardExpMonth")}
              value={draft.data.card.expMonth}
              onChange={(e) =>
                updateData({ card: { ...draft.data.card!, expMonth: e.target.value } })
              }
            />
            <Input
              label={t("vault.cardExpYear")}
              value={draft.data.card.expYear}
              onChange={(e) =>
                updateData({ card: { ...draft.data.card!, expYear: e.target.value } })
              }
            />
            <Input
              label={t("vault.cardCvv")}
              value={draft.data.card.code}
              onChange={(e) =>
                updateData({ card: { ...draft.data.card!, code: e.target.value } })
              }
            />
          </div>
        )}

        {draft.type === "identity" && draft.data.identity && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label={t("vault.firstName")}
              value={draft.data.identity.firstName}
              onChange={(e) =>
                updateData({ identity: { ...draft.data.identity!, firstName: e.target.value } })
              }
            />
            <Input
              label={t("vault.lastName")}
              value={draft.data.identity.lastName}
              onChange={(e) =>
                updateData({ identity: { ...draft.data.identity!, lastName: e.target.value } })
              }
            />
            <Input
              label={t("vault.company")}
              value={draft.data.identity.company}
              onChange={(e) =>
                updateData({ identity: { ...draft.data.identity!, company: e.target.value } })
              }
            />
            <Input
              label={t("auth.email")}
              value={draft.data.identity.email}
              onChange={(e) =>
                updateData({ identity: { ...draft.data.identity!, email: e.target.value } })
              }
            />
          </div>
        )}

        <Textarea
          label={t("vault.notes")}
          value={draft.data.notes}
          onChange={(e) => updateData({ notes: e.target.value })}
        />

        <div className="flex items-center justify-between pt-2 border-t border-border">
          <label className="inline-flex items-center gap-2 text-[13px] text-text cursor-pointer">
            <input
              type="checkbox"
              checked={draft.favorite}
              onChange={(e) => setDraft({ ...draft, favorite: e.target.checked })}
            />
            {t("vault.markFavorite")}
          </label>
          <div className="flex items-center gap-2">
            <Button variant="secondary" onClick={onClose}>
              {t("common.cancel")}
            </Button>
            <Button type="submit">{t("common.save")}</Button>
          </div>
        </div>
      </form>
    </Dialog>
  );
};
