// Mensajeria tipada y estructuras de estado entre popup, background y content script
import type { DecryptedCipherData, ExtensionSettings } from "@klaveo/shared";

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

export type ExtensionMessage =
  | { type: "GET_STATUS" }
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
  | { type: "LOCK_VAULT" }
  | { type: "SIGN_OUT" }
  | { type: "SYNC_VAULT" }
  | {
      type: "CREATE_ENTRY";
      entryType?: ExtensionCipherEntry["type"];
      name: string;
      username?: string;
      password?: string;
      url?: string;
      totpSecret?: string;
      notes?: string;
      card?: {
        cardholderName: string;
        number: string;
        brand?: string;
        expMonth: string;
        expYear: string;
        code: string;
      };
    }
  | {
      type: "UPDATE_ENTRY";
      entryId: string;
      name: string;
      username?: string;
      password?: string;
      url?: string;
      totpSecret?: string;
      notes?: string;
      favorite?: boolean;
    }
  | { type: "TOGGLE_FAVORITE"; entryId: string }
  | { type: "DELETE_ENTRY"; entryId: string }
  | { type: "GET_MATCHES_FOR_URL"; url: string }
  | { type: "GET_INLINE_MATCHES"; url: string }
  | { type: "GET_ALL_ITEMS" }
  | { type: "FILL_ACTIVE_TAB"; entryId: string }
  | { type: "FILL_ACTIVE_TAB_TOTP"; entryId: string }
  | { type: "FILL_CREDENTIALS"; username: string; password: string; totp?: string }
  | {
      type: "FILL_CARD";
      cardholderName: string;
      number: string;
      expMonth: string;
      expYear: string;
      code: string;
    }
  | { type: "FILL_TOTP_ONLY"; code: string }
  | { type: "COPY_TO_CLIPBOARD"; text: string; label?: string }
  | { type: "CAPTURE_PAGE_QR" }
  | { type: "SCAN_PAGE_QR" }
  | { type: "CHECK_LOGIN_SAVE_STATUS"; url: string; username: string; password: string }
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
  email: string;
  itemCount: number;
  serverUrl: string;
  connected: boolean;
}

export interface AuthActionResponse {
  ok: boolean;
  unlocked?: boolean;
  count?: number;
  connected?: boolean;
  requires2fa?: boolean;
  error?: string;
}

export interface CaptureQrResponse {
  ok: boolean;
  captured: number;
  names: string[];
}

export const SESSION_STORAGE_KEYS = {
  UNLOCKED: "klaveo_session_unlocked",
  ITEMS: "klaveo_session_items",
  USER_KEY_B64: "klaveo_session_user_key",
  USER_ID: "klaveo_session_user_id",
  ACCESS_TOKEN: "klaveo_session_access_token",
  REFRESH_TOKEN: "klaveo_session_refresh_token",
  CONNECTED: "klaveo_session_connected",
} as const;

export const LOCAL_STORAGE_KEYS = {
  SETTINGS: "klaveo_ext_settings",
  ENCRYPTED_VAULT: "klaveo_ext_encrypted_vault_v1",
  USER_EMAIL: "klaveo_ext_user_email",
  GENERATOR_HISTORY: "klaveo_ext_generator_history",
} as const;
