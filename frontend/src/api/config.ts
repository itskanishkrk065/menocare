/**
 * Centralised API origin configuration.
 * Always defaults to relative same-origin paths (`/api/v1` and `/health`) so
 * the production build works identically on MacBook localhost, phone localhost,
 * and Cloudflare Tunnel without rebuilding.
 */
const RAW_BASE = (((import.meta as any).env?.VITE_API_URL as string) || '')
  .replace(/\/api\/v1\/?$/i, '')
  .replace(/\/$/, '');

export const API_ORIGIN_BASE = RAW_BASE;
export const API_BASE = RAW_BASE ? `${RAW_BASE}/api/v1` : '/api/v1';
