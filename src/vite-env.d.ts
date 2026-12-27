/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_URL?: string;
  /** AMS (Academy Management System) REST base — default https://ams.clicktaketech.com/slasa */
  readonly VITE_AMS_API_BASE_URL?: string;
  /** Optional bearer token for the AMS API (Authorization: Bearer …). */
  readonly VITE_AMS_API_TOKEN?: string;
  /** Optional API key for the AMS API (X-API-Key header). */
  readonly VITE_AMS_API_KEY?: string;
  /** AMS request timeout in ms (default 12000). */
  readonly VITE_AMS_TIMEOUT_MS?: string;
  /** 'off' disables the AMS mock/demo fallback adapter. */
  readonly VITE_AMS_FALLBACK?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
