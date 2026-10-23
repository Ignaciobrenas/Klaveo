// Boveda principal en tres columnas: filtros y carpetas, lista buscable y detalle/edicion con TOTP en vivo
import React, { useEffect, useMemo, useState } from "react";
import {
  Clock,
  Copy,
  CreditCard,
  ExternalLink,
  FileText,
  Folder,
  FolderPlus,
  Globe,
  KeyRound,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Star,
  Trash2,
  User,
} from "lucide-react";
import { generatePassword, generateTotp } from "@klaveo/crypto";
import type { CipherType, DecryptedCipherData, Locale } from "@klaveo/shared";
import { translate } from "@klaveo/shared";
import {
  Badge,
  Button,
  Dialog,
  EmptyState,
  Input,
  PasswordField,
  SecretText,
  Select,
  Textarea,
} from "@klaveo/ui";
import type { VaultCipher, VaultFolder } from "../state/vaultStore.js";

export interface VaultWorkspaceProps {
  locale: Locale;
  folders: VaultFolder[];
  ciphers: VaultCipher[];
  selectedId: string | null;
  onSelectId: (id: string | null) => void;
  onSaveCipher: (cipher: VaultCipher) => void;
  onTrashCipher: (id: string) => void;
  onRestoreCipher: (id: string) => void;
  onDeletePermanent: (id: string) => void;
  onCreateFolder: (name: string) => void;
  onCopySecret: (label: string, value: string) => void;
  onOpenCommandPalette: () => void;
}

type FilterKey = "all" | "favorites" | "recent" | "trash" | `folder:${string}`;

function CipherTypeIcon({ type }: { type: CipherType }) {
  if (type === "card") return <CreditCard className="h-4 w-4 text-accent" strokeWidth={1.5} />;
  if (type === "identity") return <User className="h-4 w-4 text-accent" strokeWidth={1.5} />;
  if (type === "note") return <FileText className="h-4 w-4 text-accent" strokeWidth={1.5} />;
  return <KeyRound className="h-4 w-4 text-accent" strokeWidth={1.5} />;
}

export const VaultWorkspace: React.FC<VaultWorkspaceProps> = ({
  locale,
  folders,
  ciphers,
  selectedId,
  onSelectId,
  onSaveCipher,
  onTrashCipher,
  onRestoreCipher,
  onDeletePermanent,
  onCreateFolder,
  onCopySecret,
  onOpenCommandPalette,
}) => {
  const [filter, setFilter] = useState<FilterKey>("all");
  const [query, setQuery] = useState("");
  const [editingCipher, setEditingCipher] = useState<VaultCipher | null>(null);
  const [folderDialogOpen, setFolderDialogOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [totpState, setTotpState] = useState<{ code: string; remaining: number } | null>(null);

  const filteredCiphers = useMemo(() => {
    const q = query.trim().toLowerCase();
    return ciphers
      .filter((c) => {
        if (filter === "trash") return Boolean(c.deletedAt);
        if (c.deletedAt) return false;
        if (filter === "favorites") return c.favorite;
        if (filter.startsWith("folder:")) {
          return c.folderId === filter.slice(7);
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
        if (filter === "recent") {
          return b.updatedAt.localeCompare(a.updatedAt);
        }
        if (a.favorite !== b.favorite) return a.favorite ? -1 : 1;
        return a.data.name.localeCompare(b.data.name);
      });
  }, [ciphers, filter, query]);

  const activeCipher =
    ciphers.find((c) => c.id === selectedId) ?? filteredCiphers[0] ?? null;

  // Actualizacion cada segundo del codigo TOTP del elemento seleccionado
  useEffect(() => {
    const secret = activeCipher?.data.login?.totpSecret;
    if (!secret) {
      setTotpState(null);
      return;
    }
    let mounted = true;
    const refresh = async () => {
      try {
        const res = await generateTotp({ secret });
        if (mounted) {
          setTotpState({ code: res.code, remaining: res.remainingSeconds });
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
    <div className="grid h-full grid-cols-1 lg:grid-cols-[210px_300px_1fr] overflow-hidden">
      {/* Columna 1: Filtros y carpetas */}
      <aside className="flex flex-col border-b lg:border-b-0 lg:border-r border-border bg-surface p-3 overflow-y-auto">
        <div className="flex flex-col gap-0.5">
          {[
            { key: "all" as const, label: translate(locale, "vault.all"), icon: KeyRound },
            { key: "favorites" as const, label: translate(locale, "vault.favorites"), icon: Star },
            { key: "recent" as const, label: translate(locale, "vault.recent"), icon: Clock },
          ].map((item) => {
            const Icon = item.icon;
            const active = filter === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setFilter(item.key)}
                className={`flex h-8 items-center gap-2.5 rounded-control px-2.5 text-[13px] cursor-pointer ${
                  active ? "bg-raised text-text font-medium" : "text-muted hover:bg-raised/60 hover:text-text"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" strokeWidth={1.5} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        <div className="mt-5 flex items-center justify-between px-2.5">
          <span className="text-[12px] font-medium text-muted">
            {translate(locale, "vault.folders")}
          </span>
          <button
            type="button"
            onClick={() => setFolderDialogOpen(true)}
            aria-label="Nueva carpeta"
            className="flex h-6 w-6 items-center justify-center rounded-control text-muted hover:bg-raised hover:text-text cursor-pointer"
          >
            <FolderPlus className="h-3.5 w-3.5" strokeWidth={1.5} />
          </button>
        </div>

        <div className="mt-1 flex flex-col gap-0.5">
          {folders.map((folder) => {
            const key: FilterKey = `folder:${folder.id}`;
            const active = filter === key;
            return (
              <button
                key={folder.id}
                type="button"
                onClick={() => setFilter(key)}
                className={`flex h-8 items-center gap-2.5 rounded-control px-2.5 text-[13px] cursor-pointer ${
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
            className={`flex h-8 w-full items-center gap-2.5 rounded-control px-2.5 text-[13px] cursor-pointer ${
              filter === "trash"
                ? "bg-raised text-text font-medium"
                : "text-muted hover:bg-raised/60 hover:text-text"
            }`}
          >
            <Trash2 className="h-4 w-4 shrink-0" strokeWidth={1.5} />
            <span>{translate(locale, "vault.trash")}</span>
          </button>
        </div>
      </aside>

      {/* Columna 2: Buscador y lista de elementos */}
      <section className="flex flex-col border-b lg:border-b-0 lg:border-r border-border bg-bg overflow-hidden">
        <div className="flex items-center gap-2 border-b border-border p-3">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
              strokeWidth={1.5}
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={translate(locale, "vault.searchPlaceholder")}
              className="h-8 w-full rounded-control border border-border bg-surface pl-8 pr-2 text-[13px] text-text placeholder:text-muted focus:border-accent"
            />
          </div>
          <button
            type="button"
            onClick={onOpenCommandPalette}
            title="Paleta de comandos (Ctrl+K)"
            className="hidden sm:inline-flex h-8 items-center rounded-control border border-border bg-surface px-2 text-[11px] text-muted hover:text-text text-secret cursor-pointer"
          >
            Ctrl+K
          </button>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-border">
          {filteredCiphers.length === 0 ? (
            <div className="p-4">
              <EmptyState
                icon={<KeyRound className="h-5 w-5" strokeWidth={1.5} />}
                title="Sin elementos"
                description={translate(locale, "vault.emptyFolder")}
                action={
                  <Button size="compact" onClick={openNewCipher}>
                    <Plus className="h-4 w-4" strokeWidth={1.5} />
                    {translate(locale, "vault.newItem")}
                  </Button>
                }
              />
            </div>
          ) : (
            filteredCiphers.map((item) => {
              const selected = activeCipher?.id === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectId(item.id)}
                  className={`flex w-full items-center gap-3 px-3.5 py-3 text-left transition-colors cursor-pointer ${
                    selected ? "bg-raised" : "hover:bg-surface"
                  }`}
                >
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-control border border-border bg-surface">
                    <CipherTypeIcon type={item.type} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-[13px] font-medium text-text">
                        {item.data.name}
                      </span>
                      {item.favorite && (
                        <Star
                          className="h-3.5 w-3.5 shrink-0 fill-accent text-accent"
                          strokeWidth={1.5}
                        />
                      )}
                    </div>
                    <div className="truncate text-caption">
                      {item.data.login?.username ||
                        item.data.card?.brand ||
                        item.data.identity?.email ||
                        "Nota segura"}
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>

        <div className="border-t border-border bg-surface p-3">
          <Button onClick={openNewCipher} className="w-full" size="compact">
            <Plus className="h-4 w-4" strokeWidth={1.5} />
            {translate(locale, "vault.newItem")}
          </Button>
        </div>
      </section>

      {/* Columna 3: Detalle del elemento */}
      <section className="flex flex-col overflow-y-auto bg-bg p-6">
        {!activeCipher ? (
          <EmptyState
            icon={<KeyRound className="h-5 w-5" strokeWidth={1.5} />}
            title="Selecciona un elemento"
            description="Elige una credencial de la lista o pulsa Ctrl+K para buscar con el teclado."
          />
        ) : (
          <div className="mx-auto flex w-full max-w-2xl flex-col gap-5">
            <header className="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-4">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-panel border border-border bg-surface">
                  <CipherTypeIcon type={activeCipher.type} />
                </div>
                <div>
                  <h2 className="text-title text-text">{activeCipher.data.name}</h2>
                  <p className="text-caption">
                    {activeCipher.data.login?.uris[0]?.uri ||
                      (activeCipher.type === "card"
                        ? "Tarjeta de pago"
                        : activeCipher.type === "identity"
                          ? "Identidad"
                          : "Nota segura")}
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
                      {translate(locale, "vault.restore")}
                    </Button>
                    <Button
                      size="compact"
                      variant="danger"
                      onClick={() => onDeletePermanent(activeCipher.id)}
                    >
                      <Trash2 className="h-4 w-4" strokeWidth={1.5} />
                      Eliminar
                    </Button>
                  </>
                ) : (
                  <>
                    <Button
                      size="compact"
                      variant="secondary"
                      onClick={() => setEditingCipher(structuredClone(activeCipher))}
                    >
                      <Pencil className="h-4 w-4" strokeWidth={1.5} />
                      Editar
                    </Button>
                    <Button
                      size="compact"
                      variant="danger"
                      onClick={() => onTrashCipher(activeCipher.id)}
                    >
                      <Trash2 className="h-4 w-4" strokeWidth={1.5} />
                      Papelera
                    </Button>
                  </>
                )}
              </div>
            </header>

            {/* Campos especificos de acceso */}
            {activeCipher.type === "login" && activeCipher.data.login && (
              <div className="flex flex-col gap-3">
                {activeCipher.data.login.username && (
                  <SecretText
                    label="Usuario"
                    value={activeCipher.data.login.username}
                    maskedByDefault={false}
                    allowReveal={false}
                    onCopy={(v) => onCopySecret("Usuario", v)}
                  />
                )}
                {activeCipher.data.login.password && (
                  <SecretText
                    label="Contraseña"
                    value={activeCipher.data.login.password}
                    maskedByDefault
                    onCopy={(v) => onCopySecret("Contraseña", v)}
                  />
                )}
                {totpState && (
                  <div className="flex items-center justify-between rounded-control border border-border bg-surface px-3.5 py-2.5">
                    <div>
                      <div className="text-caption">Codigo de verificacion (TOTP)</div>
                      <div className="mt-0.5 flex items-baseline gap-2.5">
                        <span className="text-[20px] font-semibold tracking-widest text-accent text-secret">
                          {totpState.code.slice(0, 3)} {totpState.code.slice(3)}
                        </span>
                        <Badge variant={totpState.remaining <= 5 ? "warning" : "primary"}>
                          {totpState.remaining} s
                        </Badge>
                      </div>
                    </div>
                    <Button
                      size="compact"
                      variant="secondary"
                      onClick={() => onCopySecret("Codigo TOTP", totpState.code)}
                    >
                      <Copy className="h-4 w-4" strokeWidth={1.5} />
                      Copiar
                    </Button>
                  </div>
                )}

                {activeCipher.data.login.uris.length > 0 && (
                  <div className="flex flex-col gap-2 rounded-panel border border-border bg-surface p-3.5">
                    <div className="text-caption">Sitios web</div>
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
                          Abrir
                          <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.5} />
                        </a>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Tarjeta de pago */}
            {activeCipher.type === "card" && activeCipher.data.card && (
              <div className="flex flex-col gap-3">
                <SecretText
                  label="Titular"
                  value={activeCipher.data.card.cardholderName}
                  maskedByDefault={false}
                  allowReveal={false}
                  onCopy={(v) => onCopySecret("Titular", v)}
                />
                <SecretText
                  label="Numero de tarjeta"
                  value={activeCipher.data.card.number}
                  maskedByDefault
                  onCopy={(v) => onCopySecret("Numero de tarjeta", v)}
                />
                <div className="grid grid-cols-2 gap-3">
                  <SecretText
                    label="Caducidad"
                    value={`${activeCipher.data.card.expMonth}/${activeCipher.data.card.expYear}`}
                    maskedByDefault={false}
                    allowReveal={false}
                    onCopy={(v) => onCopySecret("Caducidad", v)}
                  />
                  <SecretText
                    label="Codigo de seguridad"
                    value={activeCipher.data.card.code}
                    maskedByDefault
                    onCopy={(v) => onCopySecret("Codigo CVV", v)}
                  />
                </div>
              </div>
            )}

            {/* Identidad */}
            {activeCipher.type === "identity" && activeCipher.data.identity && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-panel border border-border bg-surface p-4 text-[13px]">
                <div>
                  <span className="text-caption">Nombre</span>
                  <div>
                    {activeCipher.data.identity.firstName} {activeCipher.data.identity.lastName}
                  </div>
                </div>
                <div>
                  <span className="text-caption">Empresa</span>
                  <div>{activeCipher.data.identity.company || "-"}</div>
                </div>
                <div>
                  <span className="text-caption">Correo</span>
                  <div>{activeCipher.data.identity.email || "-"}</div>
                </div>
                <div>
                  <span className="text-caption">Telefono</span>
                  <div>{activeCipher.data.identity.phone || "-"}</div>
                </div>
              </div>
            )}

            {/* Campos personalizados */}
            {activeCipher.data.customFields.length > 0 && (
              <div className="flex flex-col gap-2">
                <div className="text-[13px] font-medium text-text">Campos personalizados</div>
                {activeCipher.data.customFields.map((field, idx) => (
                  <SecretText
                    key={idx}
                    label={field.name}
                    value={field.value}
                    maskedByDefault={field.type === "hidden"}
                    onCopy={(v) => onCopySecret(field.name, v)}
                  />
                ))}
              </div>
            )}

            {/* Notas */}
            {activeCipher.data.notes && (
              <div className="rounded-panel border border-border bg-surface p-4">
                <div className="text-caption mb-1.5">Notas</div>
                <pre className="whitespace-pre-wrap font-sans text-[13px] text-text">
                  {activeCipher.data.notes}
                </pre>
              </div>
            )}

            <footer className="text-caption pt-2 border-t border-border">
              Actualizado el {new Date(activeCipher.updatedAt).toLocaleString("es-ES")} · Revision{" "}
              {activeCipher.revision}
            </footer>
          </div>
        )}
      </section>

      {/* Dialogo de alta y edicion de elemento */}
      <CipherEditorDialog
        cipher={editingCipher}
        folders={folders}
        onClose={() => setEditingCipher(null)}
        onSave={(updated) => {
          onSaveCipher({
            ...updated,
            revision: updated.revision + 1,
            updatedAt: new Date().toISOString(),
          });
          setEditingCipher(null);
        }}
      />

      {/* Dialogo para crear carpeta */}
      <Dialog
        open={folderDialogOpen}
        onOpenChange={setFolderDialogOpen}
        title="Nueva carpeta"
        description="El nombre de la carpeta se cifra localmente con tu clave de usuario."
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
            label="Nombre de la carpeta"
            value={newFolderName}
            onChange={(e) => setNewFolderName(e.target.value)}
            placeholder="Infraestructura"
            required
          />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setFolderDialogOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit">Crear carpeta</Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
};

// ---------------------------------------------------------------------------
// Dialogo modal de edicion para acceso, tarjeta, identidad y nota segura
// ---------------------------------------------------------------------------
const CipherEditorDialog: React.FC<{
  cipher: VaultCipher | null;
  folders: VaultFolder[];
  onClose: () => void;
  onSave: (cipher: VaultCipher) => void;
}> = ({ cipher, folders, onClose, onSave }) => {
  const [draft, setDraft] = useState<VaultCipher | null>(cipher);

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
      title={draft.data.name ? `Editar ${draft.data.name}` : "Nuevo elemento"}
      maxWidthClass="max-w-xl"
    >
      <form onSubmit={handleSubmit} className="flex max-h-[75vh] flex-col gap-4 overflow-y-auto pr-1">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Select
            label="Tipo de elemento"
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
              { value: "login", label: "Acceso" },
              { value: "card", label: "Tarjeta" },
              { value: "identity", label: "Identidad" },
              { value: "note", label: "Nota segura" },
            ]}
          />

          <Select
            label="Carpeta"
            value={draft.folderId ?? ""}
            onChange={(e) => setDraft({ ...draft, folderId: e.target.value || null })}
            options={[
              { value: "", label: "Sin carpeta" },
              ...folders.map((f) => ({ value: f.id, label: f.name })),
            ]}
          />
        </div>

        <Input
          label="Nombre"
          value={draft.data.name}
          onChange={(e) => updateData({ name: e.target.value })}
          placeholder="GitHub, AWS, Tarjeta empresa..."
          required
        />

        {draft.type === "login" && (
          <>
            <Input
              label="Usuario o correo"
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
            <PasswordField
              label="Contraseña"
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
            <Input
              label="Sitio web principal"
              value={draft.data.login?.uris[0]?.uri ?? ""}
              placeholder="https://github.com"
              onChange={(e) =>
                updateData({
                  login: {
                    username: draft.data.login?.username ?? "",
                    password: draft.data.login?.password ?? "",
                    totpSecret: draft.data.login?.totpSecret,
                    uris: e.target.value ? [{ uri: e.target.value, match: "domain" }] : [],
                  },
                })
              }
            />
            <Input
              label="Clave secreta TOTP (opcional, Base32)"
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
              label="Titular"
              value={draft.data.card.cardholderName}
              onChange={(e) =>
                updateData({ card: { ...draft.data.card!, cardholderName: e.target.value } })
              }
            />
            <Input
              label="Numero"
              value={draft.data.card.number}
              onChange={(e) =>
                updateData({ card: { ...draft.data.card!, number: e.target.value } })
              }
            />
            <Input
              label="Mes caducidad (MM)"
              value={draft.data.card.expMonth}
              onChange={(e) =>
                updateData({ card: { ...draft.data.card!, expMonth: e.target.value } })
              }
            />
            <Input
              label="Ano caducidad (AAAA)"
              value={draft.data.card.expYear}
              onChange={(e) =>
                updateData({ card: { ...draft.data.card!, expYear: e.target.value } })
              }
            />
            <Input
              label="CVV"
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
              label="Nombre"
              value={draft.data.identity.firstName}
              onChange={(e) =>
                updateData({ identity: { ...draft.data.identity!, firstName: e.target.value } })
              }
            />
            <Input
              label="Apellidos"
              value={draft.data.identity.lastName}
              onChange={(e) =>
                updateData({ identity: { ...draft.data.identity!, lastName: e.target.value } })
              }
            />
            <Input
              label="Empresa"
              value={draft.data.identity.company}
              onChange={(e) =>
                updateData({ identity: { ...draft.data.identity!, company: e.target.value } })
              }
            />
            <Input
              label="Correo"
              value={draft.data.identity.email}
              onChange={(e) =>
                updateData({ identity: { ...draft.data.identity!, email: e.target.value } })
              }
            />
          </div>
        )}

        <Textarea
          label="Notas"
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
            Marcar como favorito
          </label>
          <div className="flex items-center gap-2">
            <Button variant="secondary" onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit">Guardar cambios</Button>
          </div>
        </div>
      </form>
    </Dialog>
  );
};
