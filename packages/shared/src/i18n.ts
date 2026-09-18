// Sistema de internacionalizacion (es, ca, en) con textos en capitalizacion de frase y sin emojis

export type Locale = "es" | "ca" | "en";

const MESSAGES = {
  es: {
    "app.name": "Klaveo",
    "app.tagline": "Gestor de contraseñas zero-knowledge para equipos",
    "auth.loginTitle": "Iniciar sesión",
    "auth.registerTitle": "Crear cuenta",
    "auth.unlockTitle": "Desbloquear la bóveda",
    "auth.email": "Correo electrónico",
    "auth.masterPassword": "Contraseña maestra",
    "auth.masterPasswordWarning":
      "La contraseña maestra no se puede recuperar si la olvidas. Klaveo nunca la almacena ni puede leer tus secretos.",
    "auth.signIn": "Iniciar sesión",
    "auth.createAccount": "Crear cuenta",
    "auth.unlock": "Desbloquear",
    "auth.signOut": "Cerrar sesión",
    "auth.twoFactorCode": "Código de verificación",
    "auth.wrongPassword": "La contraseña maestra no es correcta.",
    "vault.all": "Todos",
    "vault.favorites": "Favoritos",
    "vault.recent": "Recientes",
    "vault.folders": "Carpetas",
    "vault.collections": "Colecciones",
    "vault.trash": "Papelera",
    "vault.newItem": "Nuevo elemento",
    "vault.searchPlaceholder": "Buscar en la bóveda...",
    "vault.emptyFolder":
      "Esta carpeta no tiene elementos. Crea el primero con Nuevo elemento.",
    "vault.copyUsername": "Copiar usuario",
    "vault.copyPassword": "Copiar contraseña",
    "vault.copyTotp": "Copiar código",
    "vault.copiedClipboard": "Copiado. Se borrará del portapapeles en {seconds} s.",
    "vault.lock": "Bloquear bóveda",
    "vault.saveChanges": "Guardar cambios",
    "vault.delete": "Mover a la papelera",
    "vault.restore": "Restaurar",
    "nav.vault": "Bóveda",
    "nav.generator": "Generador",
    "nav.health": "Informe de salud",
    "nav.sends": "Envíos temporales",
    "nav.importExport": "Importar y exportar",
    "nav.organizations": "Organizaciones",
    "nav.settings": "Ajustes",
    "admin.overview": "Resumen",
    "admin.members": "Miembros",
    "admin.groups": "Grupos y colecciones",
    "admin.policies": "Políticas",
    "admin.events": "Registro de eventos",
    "admin.reports": "Informes",
    "admin.ssoScim": "SSO y SCIM",
    "admin.inviteMembers": "Invitar miembros",
  },
  ca: {
    "app.name": "Klaveo",
    "app.tagline": "Gestor de contrasenyes zero-knowledge per a equips",
    "auth.loginTitle": "Iniciar sessió",
    "auth.registerTitle": "Crear compte",
    "auth.unlockTitle": "Desbloquejar la caixa forta",
    "auth.email": "Correu electrònic",
    "auth.masterPassword": "Contrasenya mestra",
    "auth.masterPasswordWarning":
      "La contrasenya mestra no es pot recuperar si l'oblides. Klaveo no la desa mai ni pot llegir els teus secrets.",
    "auth.signIn": "Iniciar sessió",
    "auth.createAccount": "Crear compte",
    "auth.unlock": "Desbloquejar",
    "auth.signOut": "Tancar sessió",
    "auth.twoFactorCode": "Codi de verificació",
    "auth.wrongPassword": "La contrasenya mestra no és correcta.",
    "vault.all": "Tots",
    "vault.favorites": "Preferits",
    "vault.recent": "Recents",
    "vault.folders": "Carpetes",
    "vault.collections": "Col·leccions",
    "vault.trash": "Paperera",
    "vault.newItem": "Nou element",
    "vault.searchPlaceholder": "Cercar a la caixa forta...",
    "vault.emptyFolder":
      "Aquesta carpeta no té elements. Crea el primer amb Nou element.",
    "vault.copyUsername": "Copiar usuari",
    "vault.copyPassword": "Copiar contrasenya",
    "vault.copyTotp": "Copiar codi",
    "vault.copiedClipboard": "Copiat. S'esborrarà del porta-retalls en {seconds} s.",
    "vault.lock": "Bloquejar caixa forta",
    "vault.saveChanges": "Desar canvis",
    "vault.delete": "Moure a la paperera",
    "vault.restore": "Restaurar",
    "nav.vault": "Caixa forta",
    "nav.generator": "Generador",
    "nav.health": "Informe de salut",
    "nav.sends": "Enviaments temporals",
    "nav.importExport": "Importar i exportar",
    "nav.organizations": "Organitzacions",
    "nav.settings": "Configuració",
    "admin.overview": "Resum",
    "admin.members": "Membres",
    "admin.groups": "Grups i col·leccions",
    "admin.policies": "Polítiques",
    "admin.events": "Registre d'esdeveniments",
    "admin.reports": "Informes",
    "admin.ssoScim": "SSO i SCIM",
    "admin.inviteMembers": "Convidar membres",
  },
  en: {
    "app.name": "Klaveo",
    "app.tagline": "Zero-knowledge password manager for teams",
    "auth.loginTitle": "Sign in",
    "auth.registerTitle": "Create account",
    "auth.unlockTitle": "Unlock vault",
    "auth.email": "Email address",
    "auth.masterPassword": "Master password",
    "auth.masterPasswordWarning":
      "Your master password cannot be recovered if forgotten. Klaveo never stores it and cannot read your secrets.",
    "auth.signIn": "Sign in",
    "auth.createAccount": "Create account",
    "auth.unlock": "Unlock",
    "auth.signOut": "Sign out",
    "auth.twoFactorCode": "Verification code",
    "auth.wrongPassword": "The master password is incorrect.",
    "vault.all": "All items",
    "vault.favorites": "Favorites",
    "vault.recent": "Recent",
    "vault.folders": "Folders",
    "vault.collections": "Collections",
    "vault.trash": "Trash",
    "vault.newItem": "New item",
    "vault.searchPlaceholder": "Search vault...",
    "vault.emptyFolder": "This folder has no items. Create the first one with New item.",
    "vault.copyUsername": "Copy username",
    "vault.copyPassword": "Copy password",
    "vault.copyTotp": "Copy code",
    "vault.copiedClipboard": "Copied. Clipboard will clear in {seconds} s.",
    "vault.lock": "Lock vault",
    "vault.saveChanges": "Save changes",
    "vault.delete": "Move to trash",
    "vault.restore": "Restore",
    "nav.vault": "Vault",
    "nav.generator": "Generator",
    "nav.health": "Health report",
    "nav.sends": "Temporary sends",
    "nav.importExport": "Import and export",
    "nav.organizations": "Organizations",
    "nav.settings": "Settings",
    "admin.overview": "Overview",
    "admin.members": "Members",
    "admin.groups": "Groups and collections",
    "admin.policies": "Policies",
    "admin.events": "Audit events",
    "admin.reports": "Reports",
    "admin.ssoScim": "SSO and SCIM",
    "admin.inviteMembers": "Invite members",
  },
} as const;

export type TranslationKey = keyof typeof MESSAGES.es;

/**
 * Traduce una clave de interfaz con interpolacion opcional de parametros {clave}.
 */
export function translate(
  locale: Locale,
  key: TranslationKey,
  params?: Record<string, string | number>,
): string {
  const dict = MESSAGES[locale] ?? MESSAGES.es;
  let text: string = dict[key] ?? MESSAGES.es[key] ?? key;
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      text = text.replace(`{${k}}`, String(v));
    }
  }
  return text;
}

/**
 * Detecta el idioma preferido del navegador entre es, ca y en.
 */
export function detectBrowserLocale(navigatorLanguage?: string): Locale {
  const lang = (navigatorLanguage ?? "es").toLowerCase();
  if (lang.startsWith("ca")) return "ca";
  if (lang.startsWith("en")) return "en";
  return "es";
}
