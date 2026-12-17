import { apiRequest } from './client';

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

export const pageLayoutsApi = {
  get: (pageId: string): Promise<PageLayoutResponse> =>
    apiRequest<PageLayoutResponse>(`/page-layouts/${encodeURIComponent(pageId)}`),
  save: (pageId: string, items: PageComponentItem[]): Promise<PageLayoutResponse> =>
    apiRequest<PageLayoutResponse>(`/page-layouts/${encodeURIComponent(pageId)}`, {
      method: 'PUT',
      body: JSON.stringify({ version: 1, page_id: pageId, items }),
    }),
  reset: (pageId: string): Promise<PageLayoutResponse> =>
    apiRequest<PageLayoutResponse>(`/page-layouts/${encodeURIComponent(pageId)}/reset`, {
      method: 'POST',
    }),
};
