// Mensajeria tipada y estructuras de estado entre popup, background y content script
import type { DecryptedCipherData, ExtensionSettings, UriMatchMode } from "@klaveo/shared";

export interface ExtensionCipherEntry {
  id: string;
  type: "login" | "card" | "identity" | "note";
  favorite: boolean;
  data: DecryptedCipherData;
}

export interface InlineMatchSummary {
  id: string;
  name: string;
  username: string;
  hasTotp: boolean;
}

export interface PendingSaveCandidate {
  url: string;
  hostname: string;
  username: string;
  password: string;
  mode: "new" | "update";
  updateEntryId?: string;
  entryName?: string;
  createdAt: number;
}

export interface CardInputPayload {
  cardholderName: string;
  number: string;
  brand?: string;
  expMonth: string;
  expYear: string;
  code: string;
}

export interface IdentityInputPayload {
  title?: string;
  firstName: string;
  lastName: string;
  company?: string;
  email: string;
  phone?: string;
  address1?: string;
  city?: string;
  postalCode?: string;
  country?: string;
  taxId?: string;
}

export interface CustomFieldInput {
  name: string;
  value: string;
  type: "text" | "hidden" | "boolean";
}

export interface UriEntryInput {
  uri: string;
  match?: UriMatchMode;
}

export type ExtensionMessage =
  | { type: "GET_STATUS" }
  | { type: "GET_ACTIVE_WEB_TAB" }
  | {
      type: "REGISTER_VAULT";
      email: string;
      name: string;
      masterPassword: string;
      serverUrl?: string;
    }
  | {
      type: "LOGIN_OR_UNLOCK";
      email: string;
      masterPassword: string;
      serverUrl?: string;
      twoFactorCode?: string;
    }
  | { type: "UNLOCK_WITH_PIN"; pin: string }
  | { type: "SET_PIN"; pin: string }
  | { type: "CLEAR_PIN" }
  | { type: "LOCK_VAULT" }
  | { type: "SIGN_OUT" }
  | { type: "SYNC_VAULT" }
  | { type: "TEST_SERVER_CONNECTION"; serverUrl: string }
  | {
      type: "CREATE_ENTRY";
      entryType?: ExtensionCipherEntry["type"];
      name: string;
      username?: string;
      password?: string;
      url?: string;
      uris?: UriEntryInput[];
      totpSecret?: string;
      notes?: string;
      favorite?: boolean;
      customFields?: CustomFieldInput[];
      card?: CardInputPayload;
      identity?: IdentityInputPayload;
    }
  | {
      type: "UPDATE_ENTRY";
      entryId: string;
      name: string;
      username?: string;
      password?: string;
      url?: string;
      uris?: UriEntryInput[];
      totpSecret?: string;
      notes?: string;
      favorite?: boolean;
      customFields?: CustomFieldInput[];
      card?: CardInputPayload;
      identity?: IdentityInputPayload;
    }
  | { type: "TOGGLE_FAVORITE"; entryId: string }
  | { type: "DELETE_ENTRY"; entryId: string }
  | { type: "GET_MATCHES_FOR_URL"; url: string }
  | { type: "GET_INLINE_MATCHES"; url: string }
  | { type: "REQUEST_AUTOFILL_ON_LOAD"; url: string }
  | { type: "GET_ALL_ITEMS" }
  | { type: "FILL_ACTIVE_TAB"; entryId: string }
  | { type: "FILL_ACTIVE_TAB_TOTP"; entryId: string }
  | {
      type: "FILL_CREDENTIALS";
      username: string;
      password: string;
      totp?: string;
      copyTotp?: boolean;
      clipboardClearSeconds?: number;
    }
  | {
      type: "FILL_CARD";
      cardholderName: string;
      number: string;
      expMonth: string;
      expYear: string;
      code: string;
    }
  | {
      type: "FILL_IDENTITY";
      identity: IdentityInputPayload;
    }
  | { type: "FILL_TOTP_ONLY"; code: string; clipboardClearSeconds?: number }
  | {
      type: "COPY_TO_CLIPBOARD";
      text: string;
      label?: string;
      clearAfterSeconds?: number;
    }
  | { type: "CLEAR_CLIPBOARD_NOW" }
  | { type: "GENERATE_PASSWORD" }
  | { type: "CAPTURE_PAGE_QR" }
  | { type: "IMPORT_OTP_URIS"; uris: string[]; sourceUrl?: string }
  | { type: "SCAN_PAGE_QR" }
  | { type: "GET_EXCLUDED_DOMAINS" }
  | { type: "ADD_EXCLUDED_DOMAIN"; domainOrUrl: string }
  | { type: "REMOVE_EXCLUDED_DOMAIN"; domain: string }
  | { type: "CHECK_LOGIN_SAVE_STATUS"; url: string; username: string; password: string }
  | { type: "GET_PENDING_SAVE"; url: string }
  | { type: "CLEAR_PENDING_SAVE" }
  | {
      type: "SAVE_DETECTED_LOGIN";
      url: string;
      username: string;
      password: string;
      updateEntryId?: string;
    }
  | { type: "GET_SETTINGS" }
  | { type: "UPDATE_SETTINGS"; settings: ExtensionSettings }
  | { type: "SHOW_TOAST"; message: string };

export interface ExtensionStatusResponse {
  unlocked: boolean;
  hasAccount: boolean;
  hasPin: boolean;
  email: string;
  itemCount: number;
  serverUrl: string;
  connected: boolean;
  pendingSyncCount: number;
}

export interface AuthActionResponse {
  ok: boolean;
  unlocked?: boolean;
  count?: number;
  connected?: boolean;
  requires2fa?: boolean;
  remainingAttempts?: number;
  pinWiped?: boolean;
  error?: string;
}

export interface CaptureQrResponse {
  ok: boolean;
  captured: number;
  names: string[];
}

export interface FillActionResponse {
  ok: boolean;
  filled?: boolean;
  totpCopied?: boolean;
  code?: string;
  error?: string;
}

export interface TestConnectionResponse {
  ok: boolean;
  latencyMs?: number;
  error?: string;
}

export const SESSION_STORAGE_KEYS = {
  UNLOCKED: "klaveo_session_unlocked",
  ITEMS: "klaveo_session_items",
  USER_KEY_B64: "klaveo_session_user_key",
  USER_ID: "klaveo_session_user_id",
  ACCESS_TOKEN: "klaveo_session_access_token",
  REFRESH_TOKEN: "klaveo_session_refresh_token",
  CONNECTED: "klaveo_session_connected",
  TAB_CYCLE_STATE: "klaveo_session_tab_cycle",
  PENDING_SAVE: "klaveo_session_pending_save",
} as const;

export const LOCAL_STORAGE_KEYS = {
  SETTINGS: "klaveo_ext_settings",
  ENCRYPTED_VAULT: "klaveo_ext_encrypted_vault_v1",
  USER_EMAIL: "klaveo_ext_user_email",
  GENERATOR_HISTORY: "klaveo_ext_generator_history",
  PIN_RECORD: "klaveo_ext_pin_record_v1",
  PENDING_SYNC_OPS: "klaveo_ext_pending_sync_ops_v1",
  NEVER_SAVE_DOMAINS: "klaveo_ext_never_save_domains_v1",
  LAST_USED_MAP: "klaveo_ext_last_used_v1",
} as const;
