// Mensajeria tipada y estructuras de estado entre popup, background y content script
import type { DecryptedCipherData, ExtensionSettings } from "@klaveo/shared";

export interface ExtensionCipherEntry {
  id: string;
  type: "login" | "card" | "identity" | "note";
  favorite: boolean;
  data: DecryptedCipherData;
}

export type ExtensionMessage =
  | { type: "GET_STATUS" }
  | { type: "UNLOCK_VAULT"; masterPassword: string }
  | { type: "LOCK_VAULT" }
  | { type: "GET_MATCHES_FOR_URL"; url: string }
  | { type: "GET_ALL_ITEMS" }
  | { type: "FILL_ACTIVE_TAB"; entryId: string }
  | { type: "FILL_ACTIVE_TAB_TOTP"; entryId: string }
  | { type: "FILL_CREDENTIALS"; username: string; password: string; totp?: string }
  | { type: "FILL_TOTP_ONLY"; code: string }
  | { type: "CAPTURE_PAGE_QR" }
  | { type: "SCAN_PAGE_QR" }
  | { type: "SAVE_DETECTED_LOGIN"; url: string; username: string; password: string }
  | { type: "GET_SETTINGS" }
  | { type: "UPDATE_SETTINGS"; settings: ExtensionSettings }
  | { type: "SHOW_TOAST"; message: string };

export interface ExtensionStatusResponse {
  unlocked: boolean;
  email: string;
  itemCount: number;
}

export interface CaptureQrResponse {
  ok: boolean;
  captured: number;
  names: string[];
}

export const SESSION_STORAGE_KEYS = {
  UNLOCKED: "klaveo_session_unlocked",
  ITEMS: "klaveo_session_items",
} as const;

export const LOCAL_STORAGE_KEYS = {
  SETTINGS: "klaveo_ext_settings",
  VAULT_ITEMS: "klaveo_ext_vault_items",
  USER_EMAIL: "klaveo_ext_user_email",
} as const;
