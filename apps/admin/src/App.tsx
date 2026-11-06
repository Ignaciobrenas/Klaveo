// Consola de administracion empresarial de Klaveo: resumen, miembros, grupos/colecciones, politicas, eventos, informes y SSO/SCIM
import React, { useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Download,
  FileBarChart,
  FolderLock,
  KeyRound,
  LayoutDashboard,
  Plus,
  Search,
  Shield,
  SlidersHorizontal,
  UserPlus,
  Users,
} from "lucide-react";
import {
  type OrgPolicies,
  orgPoliciesSchema,
  type OrgRole,
} from "@klaveo/shared";
import {
  Badge,
  Banner,
  Button,
  DataTable,
  Dialog,
  Input,
  KlaveoLogo,
  Select,
  Switch,
  type TableColumn,
  ToastProvider,
  useToast,
} from "@klaveo/ui";

type AdminTab = "overview" | "members" | "collections" | "policies" | "events" | "reports" | "sso";

interface AdminMember {
  id: string;
  name: string;
  email: string;
  role: OrgRole;
  twoFactor: boolean;
  status: "Activo" | "Invitado" | "Pendiente confirmar" | "Revocado";
  recoveryEnrolled: boolean;
  lastAccess: string;
}

interface AdminEvent {
  id: string;
  createdAt: string;
  actor: string;
  type: string;
  target: string;
  ip: string;
}

const INITIAL_MEMBERS: AdminMember[] = [
  {
    id: "m-1",
    name: "Marta Ruiz",
    email: "marta.ruiz@empresa.es",
    role: "admin",
    twoFactor: true,
    status: "Activo",
    recoveryEnrolled: true,
    lastAccess: "hoy",
  },
  {
    id: "m-2",
    name: "Pau Serra",
    email: "pau.serra@empresa.es",
    role: "member",
    twoFactor: false,
    status: "Activo",
    recoveryEnrolled: true,
    lastAccess: "ayer",
  },
  {
    id: "m-3",
    name: "Laia Vidal",
    email: "laia.vidal@empresa.es",
    role: "member",
    twoFactor: true,
    status: "Invitado",
    recoveryEnrolled: false,
    lastAccess: "nunca",
  },
  {
    id: "m-4",
    name: "Carlos Mendez",
    email: "carlos.mendez@empresa.es",
    role: "auditor",
    twoFactor: true,
    status: "Activo",
    recoveryEnrolled: false,
    lastAccess: "hace 2 dias",
  },
];

const INITIAL_EVENTS: AdminEvent[] = [
  {
    id: "ev-1",
    createdAt: "2026-11-06 10:14",
    actor: "marta.ruiz@empresa.es",
    type: "org.policies_updated",
    target: "requireTwoFactor=true",
    ip: "83.42.19.104",
  },
  {
    id: "ev-2",
    createdAt: "2026-11-06 09:41",
    actor: "pau.serra@empresa.es",
    type: "cipher.accessed",
    target: "AWS Produccion (eu-west-1)",
    ip: "83.42.19.104",
  },
  {
    id: "ev-3",
    createdAt: "2026-11-05 18:22",
    actor: "marta.ruiz@empresa.es",
    type: "org.member_invited",
    target: "laia.vidal@empresa.es",
    ip: "83.42.19.104",
  },
  {
    id: "ev-4",
    createdAt: "2026-11-05 16:05",
    actor: "scim-okta",
    type: "scim.group_synced",
    target: "Ingenieria Plataforma",
    ip: "52.18.90.12",
  },
];

const ROLE_LABELS: Record<OrgRole, string> = {
  owner: "Propietario",
  admin: "Admin",
  manager: "Gestor",
  member: "Miembro",
  auditor: "Auditor",
};

function AdminConsoleInner() {
  const { pushToast } = useToast();
  const [tab, setTab] = useState<AdminTab>("members");

  // Estado de miembros y filtros
  const [members, setMembers] = useState<AdminMember[]>(INITIAL_MEMBERS);
  const [memberQuery, setMemberQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [twoFaFilter, setTwoFaFilter] = useState<string>("all");
  const [selectedMembers, setSelectedMembers] = useState<Set<string>>(new Set());
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<OrgRole>("member");

  // Colecciones y grupos
  const [collections] = useState([
    { id: "col-1", name: "Infraestructura Cloud", items: 38, groups: "DevOps, SRE", permission: "Editar" },
    { id: "col-2", name: "Banca y Facturacion", items: 14, groups: "Finanzas", permission: "Ver sin revelar" },
    { id: "col-3", name: "Redes Sociales y Marca", items: 22, groups: "Marketing", permission: "Gestionar" },
  ]);

  // Politicas empresariales (las 9 politicas de la seccion 8.2)
  const [policies, setPolicies] = useState<OrgPolicies>(() =>
    orgPoliciesSchema.parse({ requireTwoFactor: true, maxVaultTimeoutMinutes: 15 }),
  );

  // Auditoria y eventos
  const [events, setEvents] = useState<AdminEvent[]>(INITIAL_EVENTS);
  const [eventFilter, setEventFilter] = useState("");

  // SSO y SCIM
  const [ssoProtocol, setSsoProtocol] = useState<"oidc" | "saml">("oidc");
  const [ssoEnabled, setSsoEnabled] = useState(true);
  const [ssoIssuer, setSsoIssuer] = useState("https://login.microsoftonline.com/tenant-id/v2.0");
  const [verifiedDomains, setVerifiedDomains] = useState("empresa.es, ops.empresa.es");
  const [scimTokenPreview, setScimTokenPreview] = useState<string | null>(null);

  const filteredMembers = useMemo(() => {
    const q = memberQuery.trim().toLowerCase();
    return members.filter((m) => {
      if (q && !m.name.toLowerCase().includes(q) && !m.email.toLowerCase().includes(q)) {
        return false;
      }
      if (roleFilter !== "all" && m.role !== roleFilter) return false;
      if (statusFilter !== "all" && m.status !== statusFilter) return false;
      if (twoFaFilter === "active" && !m.twoFactor) return false;
      if (twoFaFilter === "missing" && m.twoFactor) return false;
      return true;
    });
  }, [members, memberQuery, roleFilter, statusFilter, twoFaFilter]);

  const memberColumns: TableColumn<AdminMember>[] = [
    {
      key: "name",
      header: "Nombre",
      sortable: true,
      sortValue: (m) => m.name,
      render: (m) => (
        <div>
          <div className="font-medium text-text">{m.name}</div>
          <div className="text-caption">{m.email}</div>
        </div>
      ),
    },
    {
      key: "role",
      header: "Rol",
      sortable: true,
      sortValue: (m) => m.role,
      render: (m) => <Badge variant="neutral">{ROLE_LABELS[m.role]}</Badge>,
    },
    {
      key: "twoFactor",
      header: "2FA",
      render: (m) =>
        m.twoFactor ? (
          <Badge variant="primary">Activo</Badge>
        ) : (
          <Badge variant="warning">Falta</Badge>
        ),
    },
    {
      key: "status",
      header: "Estado",
      sortable: true,
      sortValue: (m) => m.status,
      render: (m) => (
        <Badge
          variant={
            m.status === "Activo"
              ? "primary"
              : m.status === "Revocado"
                ? "danger"
                : "info"
          }
        >
          {m.status}
        </Badge>
      ),
    },
    {
      key: "lastAccess",
      header: "Acceso",
      render: (m) => <span className="text-muted">{m.lastAccess}</span>,
    },
  ];

  const handleBulkRevoke = () => {
    setMembers((prev) =>
      prev.map((m) => (selectedMembers.has(m.id) ? { ...m, status: "Revocado" } : m)),
    );
    setEvents((prev) => [
      {
        id: crypto.randomUUID(),
        createdAt: new Date().toISOString().slice(0, 16).replace("T", " "),
        actor: "admin@empresa.es",
        type: "org.members_bulk_revoked",
        target: `${selectedMembers.size} miembros`,
        ip: "127.0.0.1",
      },
      ...prev,
    ]);
    setSelectedMembers(new Set());
    pushToast({ message: "Acceso revocado y evento registrado en auditoria." });
  };

  const handleExportEventsCsv = () => {
    const header = "fecha,actor,tipo,objetivo,ip";
    const lines = events.map((e) => `${e.createdAt},${e.actor},${e.type},${e.target},${e.ip}`);
    const blob = new Blob([[header, ...lines].join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "klaveo-eventos-auditoria.csv";
    a.click();
    URL.revokeObjectURL(url);
    pushToast({ message: "Registro de eventos exportado en CSV." });
  };

  const nav: Array<{ id: AdminTab; label: string; icon: React.ComponentType<{ className?: string; strokeWidth?: number }> }> = [
    { id: "overview", label: "Resumen", icon: LayoutDashboard },
    { id: "members", label: "Miembros", icon: Users },
    { id: "collections", label: "Grupos y colecciones", icon: FolderLock },
    { id: "policies", label: "Politicas", icon: SlidersHorizontal },
    { id: "events", label: "Registro de eventos", icon: Activity },
    { id: "reports", label: "Informes", icon: FileBarChart },
    { id: "sso", label: "SSO y SCIM", icon: KeyRound },
  ];

  const missing2faCount = members.filter((m) => !m.twoFactor && m.status !== "Revocado").length;

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-bg text-text">
      {/* Barra lateral fija 240 px */}
      <aside className="flex w-[240px] shrink-0 flex-col border-r border-border bg-surface">
        <div className="flex h-14 items-center gap-2.5 border-b border-border px-4">
          <KlaveoLogo size={22} showWordmark />
          <Badge variant="primary">Admin</Badge>
        </div>

        <div className="border-b border-border px-4 py-3">
          <div className="text-[13px] font-medium text-text">Klaveo Operaciones SL</div>
          <div className="text-caption">Plan Empresa · Region UE</div>
        </div>

        <nav className="flex flex-1 flex-col gap-1 p-2" aria-label="Secciones de administracion">
          {nav.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`flex h-9 items-center gap-2.5 rounded-control px-2.5 text-[13px] cursor-pointer ${
                  active
                    ? "bg-raised text-text font-medium"
                    : "text-muted hover:bg-raised/60 hover:text-text"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" strokeWidth={1.5} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="border-t border-border p-3 text-caption">
          Zero-knowledge activo · El servidor no descifra credenciales.
        </div>
      </aside>

      {/* Panel principal */}
      <main className="flex-1 overflow-y-auto p-6">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
          {tab === "overview" && (
            <>
              <header>
                <h1 className="text-title text-text">Resumen de seguridad</h1>
                <p className="mt-1 text-caption">
                  Estado consolidado de cumplimiento, adopcion de 2FA y actividad reciente.
                </p>
              </header>

              {missing2faCount > 0 && (
                <Banner
                  variant="warning"
                  title={`${missing2faCount} miembro(s) sin autenticacion en dos pasos`}
                  action={
                    <Button size="compact" variant="secondary" onClick={() => setTab("members")}>
                      Revisar miembros
                    </Button>
                  }
                >
                  La politica de 2FA obligatorio exige completar la configuracion en todas las cuentas activas.
                </Banner>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {[
                  { label: "Miembros activos", value: members.filter((m) => m.status === "Activo").length, icon: Users },
                  { label: "Adopcion 2FA", value: `${Math.round(((members.length - missing2faCount) / members.length) * 100)} %`, icon: Shield },
                  { label: "Colecciones cifradas", value: collections.length, icon: FolderLock },
                  { label: "Eventos ultimas 24 h", value: events.length, icon: Activity },
                ].map((kpi) => {
                  const Icon = kpi.icon;
                  return (
                    <div key={kpi.label} className="rounded-panel border border-border bg-surface p-4">
                      <div className="flex items-center justify-between text-muted text-[12px]">
                        <span>{kpi.label}</span>
                        <Icon className="h-4 w-4" strokeWidth={1.5} />
                      </div>
                      <div className="mt-2 text-[24px] font-semibold text-text text-secret">
                        {kpi.value}
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}

          {tab === "members" && (
            <>
              <header className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h1 className="text-title text-text">Miembros</h1>
                  <p className="mt-1 text-caption">
                    Invita, confirma claves RSA-OAEP, gestiona recuperacion de cuenta y revoca accesos.
                  </p>
                </div>
                <Button onClick={() => setInviteOpen(true)}>
                  <UserPlus className="h-4 w-4" strokeWidth={1.5} />
                  Invitar miembros
                </Button>
              </header>

              <div className="flex flex-wrap items-center gap-2 rounded-panel border border-border bg-surface p-3">
                <div className="relative flex-1 min-w-[200px]">
                  <Search
                    className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
                    strokeWidth={1.5}
                  />
                  <input
                    value={memberQuery}
                    onChange={(e) => setMemberQuery(e.target.value)}
                    placeholder="Buscar por nombre o correo..."
                    className="h-8 w-full rounded-control border border-border bg-bg pl-8 pr-3 text-[13px] text-text placeholder:text-muted"
                  />
                </div>
                <Select
                  compact
                  aria-label="Filtrar por rol"
                  value={roleFilter}
                  onChange={(e) => setRoleFilter(e.target.value)}
                  options={[
                    { value: "all", label: "Rol: Todos" },
                    { value: "owner", label: "Propietario" },
                    { value: "admin", label: "Admin" },
                    { value: "manager", label: "Gestor" },
                    { value: "member", label: "Miembro" },
                    { value: "auditor", label: "Auditor" },
                  ]}
                />
                <Select
                  compact
                  aria-label="Filtrar por estado"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  options={[
                    { value: "all", label: "Estado: Todos" },
                    { value: "Activo", label: "Activo" },
                    { value: "Invitado", label: "Invitado" },
                    { value: "Revocado", label: "Revocado" },
                  ]}
                />
                <Select
                  compact
                  aria-label="Filtrar por 2FA"
                  value={twoFaFilter}
                  onChange={(e) => setTwoFaFilter(e.target.value)}
                  options={[
                    { value: "all", label: "2FA: Todos" },
                    { value: "active", label: "2FA Activo" },
                    { value: "missing", label: "Falta 2FA" },
                  ]}
                />
                {selectedMembers.size > 0 && (
                  <Button size="compact" variant="danger" onClick={handleBulkRevoke}>
                    Revocar ({selectedMembers.size})
                  </Button>
                )}
              </div>

              <DataTable
                rows={filteredMembers}
                columns={memberColumns}
                selectable
                selectedIds={selectedMembers}
                onSelectionChange={setSelectedMembers}
              />
            </>
          )}

          {tab === "collections" && (
            <>
              <header className="flex items-center justify-between">
                <div>
                  <h1 className="text-title text-text">Grupos y colecciones</h1>
                  <p className="mt-1 text-caption">
                    Control granular de permisos por grupo: ver, ver sin revelar, editar y gestionar.
                  </p>
                </div>
                <Button
                  variant="secondary"
                  onClick={() => pushToast({ message: "Nueva coleccion cifrada creada con clave de organizacion." })}
                >
                  <Plus className="h-4 w-4" strokeWidth={1.5} />
                  Nueva coleccion
                </Button>
              </header>
              <DataTable
                rows={collections}
                columns={[
                  { key: "name", header: "Coleccion", render: (c) => <span className="font-medium">{c.name}</span> },
                  { key: "items", header: "Elementos", render: (c) => <span className="text-secret">{c.items}</span> },
                  { key: "groups", header: "Grupos asignados", render: (c) => <span className="text-muted">{c.groups}</span> },
                  { key: "permission", header: "Permiso base", render: (c) => <Badge variant="primary">{c.permission}</Badge> },
                ]}
              />
            </>
          )}

          {tab === "policies" && (
            <>
              <header className="flex items-center justify-between">
                <div>
                  <h1 className="text-title text-text">Politicas de seguridad</h1>
                  <p className="mt-1 text-caption">
                    Las politicas activas se sincronizan automaticamente con el cliente web y las extensiones.
                  </p>
                </div>
                <Button
                  onClick={() =>
                    pushToast({ message: "Politicas guardadas y propagadas a todos los miembros." })
                  }
                >
                  Guardar cambios
                </Button>
              </header>

              <div className="rounded-panel border border-border bg-surface p-5 flex flex-col gap-5">
                <Switch
                  checked={policies.requireTwoFactor}
                  onCheckedChange={(v) => setPolicies({ ...policies, requireTwoFactor: v })}
                  label="2FA obligatorio para todos los miembros"
                  description="Exige TOTP o llave WebAuthn activa para acceder a colecciones de la organizacion."
                />
                <Switch
                  checked={policies.disableExport}
                  onCheckedChange={(v) => setPolicies({ ...policies, disableExport: v })}
                  label="Prohibir exportacion de la boveda"
                  description="Bloquea la descarga de archivos CSV y JSON en web y extension."
                />
                <Switch
                  checked={policies.disablePersonalVault}
                  onCheckedChange={(v) => setPolicies({ ...policies, disablePersonalVault: v })}
                  label="Prohibir bovedas personales"
                  description="Todos los elementos creados deben pertenecer a una coleccion corporativa."
                />
                <Switch
                  checked={policies.disableSends}
                  onCheckedChange={(v) => setPolicies({ ...policies, disableSends: v })}
                  label="Restringir enlaces temporales (Send)"
                  description="Impide crear enlaces publicos externos desde cuentas corporativas."
                />
                <Switch
                  checked={policies.requireSso}
                  onCheckedChange={(v) => setPolicies({ ...policies, requireSso: v })}
                  label="Inicio de sesion unico (SSO) obligatorio"
                  description="Los usuarios de dominios verificados autentican via OIDC/SAML y descifran con su maestra."
                />

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 border-t border-border pt-4">
                  <Input
                    label="Longitud minima de contraseña maestra"
                    type="number"
                    min={10}
                    max={64}
                    value={policies.masterPasswordMinLength}
                    onChange={(e) =>
                      setPolicies({ ...policies, masterPasswordMinLength: Number(e.target.value) || 12 })
                    }
                  />
                  <Input
                    label="Tiempo maximo de bloqueo (min)"
                    type="number"
                    min={1}
                    max={1440}
                    value={policies.maxVaultTimeoutMinutes ?? 15}
                    onChange={(e) =>
                      setPolicies({ ...policies, maxVaultTimeoutMinutes: Number(e.target.value) || 15 })
                    }
                  />
                  <Input
                    label="Memoria minima KDF Argon2id (KiB)"
                    type="number"
                    min={16384}
                    value={policies.minKdfMemoryKiB}
                    onChange={(e) =>
                      setPolicies({ ...policies, minKdfMemoryKiB: Number(e.target.value) || 65536 })
                    }
                  />
                </div>
              </div>
            </>
          )}

          {tab === "events" && (
            <>
              <header className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h1 className="text-title text-text">Registro de eventos y SIEM</h1>
                  <p className="mt-1 text-caption">
                    Trazabilidad completa de accesos, cambios de permisos, exportaciones y politicas.
                  </p>
                </div>
                <Button variant="secondary" onClick={handleExportEventsCsv}>
                  <Download className="h-4 w-4" strokeWidth={1.5} />
                  Exportar CSV
                </Button>
              </header>

              <Input
                compact
                placeholder="Filtrar por tipo de evento o actor..."
                value={eventFilter}
                onChange={(e) => setEventFilter(e.target.value)}
              />

              <DataTable
                rows={events.filter(
                  (e) =>
                    !eventFilter.trim() ||
                    e.type.toLowerCase().includes(eventFilter.toLowerCase()) ||
                    e.actor.toLowerCase().includes(eventFilter.toLowerCase()),
                )}
                columns={[
                  { key: "createdAt", header: "Fecha", render: (e) => <span className="text-secret text-muted">{e.createdAt}</span> },
                  { key: "type", header: "Evento", render: (e) => <Badge variant="info">{e.type}</Badge> },
                  { key: "actor", header: "Actor", render: (e) => <span>{e.actor}</span> },
                  { key: "target", header: "Objetivo", render: (e) => <span className="text-muted">{e.target}</span> },
                  { key: "ip", header: "IP", render: (e) => <span className="text-secret text-muted">{e.ip}</span> },
                ]}
              />
            </>
          )}

          {tab === "reports" && (
            <div className="flex flex-col gap-4">
              <header>
                <h1 className="text-title text-text">Informes de cumplimiento</h1>
                <p className="mt-1 text-caption">
                  Evaluacion continua de cuentas sin 2FA, inscripcion en recuperacion y salud de colecciones.
                </p>
              </header>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="rounded-panel border border-border bg-surface p-5">
                  <div className="flex items-center gap-2 font-medium text-text">
                    <AlertTriangle className="h-4 w-4 text-warning" strokeWidth={1.5} />
                    Cuentas sin 2FA activo
                  </div>
                  <p className="mt-2 text-[28px] font-semibold text-secret">{missing2faCount}</p>
                  <p className="mt-1 text-caption">
                    Se recomienda enviar recordatorio automatico o activar bloqueo por politica.
                  </p>
                </div>
                <div className="rounded-panel border border-border bg-surface p-5">
                  <div className="flex items-center gap-2 font-medium text-text">
                    <CheckCircle2 className="h-4 w-4 text-accent" strokeWidth={1.5} />
                    Recuperacion de cuenta inscrita
                  </div>
                  <p className="mt-2 text-[28px] font-semibold text-secret">
                    {members.filter((m) => m.recoveryEnrolled).length} / {members.length}
                  </p>
                  <p className="mt-1 text-caption">
                    Copia voluntaria envuelta con la clave de recuperacion de la organizacion.
                  </p>
                </div>
              </div>
            </div>
          )}

          {tab === "sso" && (
            <div className="flex flex-col gap-6">
              <header>
                <h1 className="text-title text-text">Identidad SSO y aprovisionamiento SCIM 2.0</h1>
                <p className="mt-1 text-caption">
                  Compatible con Microsoft Entra ID, Google Workspace, Okta y Keycloak.
                </p>
              </header>

              <section className="rounded-panel border border-border bg-surface p-5 flex flex-col gap-4">
                <Switch
                  checked={ssoEnabled}
                  onCheckedChange={setSsoEnabled}
                  label="Habilitar inicio de sesion unico (SSO)"
                  description="El proveedor de identidad autentica al usuario; la contraseña maestra descifra la boveda localmente."
                />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <Select
                    label="Protocolo"
                    value={ssoProtocol}
                    onChange={(e) => setSsoProtocol(e.target.value as "oidc" | "saml")}
                    options={[
                      { value: "oidc", label: "OpenID Connect (OIDC)" },
                      { value: "saml", label: "SAML 2.0" },
                    ]}
                  />
                  <Input
                    label="Dominios verificados"
                    value={verifiedDomains}
                    onChange={(e) => setVerifiedDomains(e.target.value)}
                  />
                </div>
                <Input
                  label={ssoProtocol === "oidc" ? "URL Issuer OIDC" : "URL SSO Entry Point SAML 2.0"}
                  value={ssoIssuer}
                  onChange={(e) => setSsoIssuer(e.target.value)}
                />
                <div>
                  <Button onClick={() => pushToast({ message: "Configuracion SSO guardada." })}>
                    Guardar configuracion SSO
                  </Button>
                </div>
              </section>

              <section className="rounded-panel border border-border bg-surface p-5 flex flex-col gap-4">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="font-medium text-text">Aprovisionamiento SCIM 2.0</div>
                    <div className="text-caption text-secret">
                      Endpoint base: https://vault.empresa.es/api/v1/scim/v2
                    </div>
                  </div>
                  <Button
                    variant="secondary"
                    onClick={() => {
                      const tok = `scim_${crypto.randomUUID().replace(/-/g, "")}`;
                      setScimTokenPreview(tok);
                      pushToast({ message: "Nuevo token SCIM emitido. Copialo ahora." });
                    }}
                  >
                    Generar token SCIM
                  </Button>
                </div>
                {scimTokenPreview && (
                  <Banner variant="info" title="Token SCIM (se muestra una sola vez)">
                    <code className="text-secret break-all">{scimTokenPreview}</code>
                  </Banner>
                )}
              </section>
            </div>
          )}
        </div>
      </main>

      {/* Dialogo invitar miembro */}
      <Dialog
        open={inviteOpen}
        onOpenChange={setInviteOpen}
        title="Invitar miembro"
        description="El miembro recibira invitacion por correo; tras aceptarla, un administrador confirmara su clave publica RSA."
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!inviteEmail.trim()) return;
            setMembers((prev) => [
              {
                id: crypto.randomUUID(),
                name: inviteEmail.split("@")[0]!,
                email: inviteEmail.trim().toLowerCase(),
                role: inviteRole,
                twoFactor: false,
                status: "Invitado",
                recoveryEnrolled: false,
                lastAccess: "nunca",
              },
              ...prev,
            ]);
            setInviteEmail("");
            setInviteOpen(false);
            pushToast({ message: "Invitacion enviada correctamente." });
          }}
          className="flex flex-col gap-4"
        >
          <Input
            label="Correo corporativo"
            type="email"
            value={inviteEmail}
            onChange={(e) => setInviteEmail(e.target.value)}
            placeholder="nuevo.miembro@empresa.es"
            required
          />
          <Select
            label="Rol en la organizacion"
            value={inviteRole}
            onChange={(e) => setInviteRole(e.target.value as OrgRole)}
            options={[
              { value: "member", label: "Miembro" },
              { value: "manager", label: "Gestor" },
              { value: "admin", label: "Administrador" },
              { value: "auditor", label: "Auditor (solo lectura de eventos e informes)" },
            ]}
          />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setInviteOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit">Enviar invitacion</Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}

export const App: React.FC = () => (
  <ToastProvider>
    <AdminConsoleInner />
  </ToastProvider>
);
