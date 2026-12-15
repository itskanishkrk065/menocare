import { getAuthToken } from './client';
import { API_BASE } from './config';

export interface PageComponentItem {
  instance_id: string;
  component_id: string;
  visible: boolean;
  order: number;
  width_units: number;
  height_units?: number;
  size?: 'S' | 'M' | 'L';
  size_preset?: 'S' | 'M' | 'L' | 'custom';
  orientation?: 'horizontal' | 'vertical';
  view?: 'chart' | 'summary';
  x?: number;
  y?: number;
  config: Record<string, any>;
}

export interface PageLayoutResponse {
  version: number;
  page_id: string;
  layout_mode?: 'grid' | 'free';
  is_default: boolean;
  items: PageComponentItem[];
}

async function requestPageLayout(path: string, init?: RequestInit): Promise<PageLayoutResponse> {
  const token = getAuthToken();
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init?.headers || {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err: any = new Error(data?.detail || `Request failed (${res.status})`);
    err.response = { data };
    throw err;
  }
  return data as PageLayoutResponse;
}

export const pageLayoutsApi = {
  get: (pageId: string): Promise<PageLayoutResponse> =>
    requestPageLayout(`/page-layouts/${encodeURIComponent(pageId)}`),
  save: (pageId: string, items: PageComponentItem[]): Promise<PageLayoutResponse> =>
    requestPageLayout(`/page-layouts/${encodeURIComponent(pageId)}`, {
      method: 'PUT',
      body: JSON.stringify({ version: 1, page_id: pageId, items }),
    }),
  reset: (pageId: string): Promise<PageLayoutResponse> =>
    requestPageLayout(`/page-layouts/${encodeURIComponent(pageId)}/reset`, {
      method: 'POST',
    }),
};
