const API_BASE = '/api';

export function getAuthToken(): string | null {
  return localStorage.getItem('token');
}

export function setAuthToken(token: string) {
  localStorage.setItem('token', token);
}

export function clearAuthToken() {
  localStorage.removeItem('token');
  localStorage.removeItem('user');
}

export async function apiRequest<T = any>(
  endpoint: string,
  options: RequestInit = {}
): Promise<T> {
  const token = getAuthToken();
  const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;
  const headers: Record<string, string> = {
    ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
    ...(options.headers as Record<string, string> || {}),
  };

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const response = await fetch(`${API_BASE}${endpoint}`, {
    ...options,
    headers,
  });

  if (response.status === 401) {
    clearAuthToken();
    if (window.location.pathname !== '/login' && window.location.pathname !== '/scan/login') {
      window.location.href = '/login';
    }
    throw new Error('Unauthorized');
  }

  if (!response.ok) {
    let errorMsg = `HTTP Error ${response.status}`;
    try {
      const err = await response.json();
      errorMsg = err.detail || err.message || errorMsg;
    } catch (e) {}
    throw new Error(errorMsg);
  }

  const contentType = response.headers.get('content-type');
  if (contentType && contentType.includes('application/json')) {
    return response.json();
  }
  return response as any;
}

export async function fetchAuthorizedBlobUrl(endpoint: string): Promise<string> {
  const token = getAuthToken();
  const res = await fetch(`${API_BASE}${endpoint}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) {
    const err = await res.json().catch(() => null);
    throw new Error(err?.detail || `HTTP Error ${res.status}`);
  }
  const blob = await res.blob();
  return window.URL.createObjectURL(blob);
}

// ── 13-TABLE & QR LIFECYCLE API METHODS ────────────────────────────

export const trackerApi = {
  // Locations
  getLocations: () => apiRequest('/locations'),

  // Business Parties
  getBusinessParties: (params?: { party_type?: string; search?: string }) => {
    const qs = new URLSearchParams();
    if (params?.party_type) qs.append('party_type', params.party_type);
    if (params?.search) qs.append('search', params.search);
    return apiRequest(`/business-parties?${qs.toString()}`);
  },
  createBusinessParty: (data: any) =>
    apiRequest('/business-parties', { method: 'POST', body: JSON.stringify(data) }),

  // Part Catalog
  getPartCatalog: (params?: { search?: string }) => {
    const qs = new URLSearchParams();
    if (params?.search) qs.append('search', params.search);
    return apiRequest(`/part-catalog?${qs.toString()}`);
  },
  createPartCatalog: (data: any) =>
    apiRequest('/part-catalog', { method: 'POST', body: JSON.stringify(data) }),

  // Part Units (Serialized QR Traceability)
  getPartUnits: (params?: { catalog_id?: string; location_id?: string; status?: string; search?: string }) => {
    const qs = new URLSearchParams();
    if (params?.catalog_id) qs.append('catalog_id', params.catalog_id);
    if (params?.location_id) qs.append('location_id', params.location_id);
    if (params?.status) qs.append('status', params.status);
    if (params?.search) qs.append('search', params.search);
    return apiRequest(`/part-units?${qs.toString()}`);
  },
  registerPartUnit: (data: any) =>
    apiRequest('/part-units/register', { method: 'POST', body: JSON.stringify(data) }),
  getPartUnitDossier: (uid: string, params?: { movement_type?: string; search?: string; sort?: 'asc' | 'desc' }) => {
    const qs = new URLSearchParams();
    if (params?.movement_type) qs.append('movement_type', params.movement_type);
    if (params?.search) qs.append('search', params.search);
    if (params?.sort) qs.append('sort', params.sort);
    const query = qs.toString();
    return apiRequest(`/part-units/${encodeURIComponent(uid)}${query ? `?${query}` : ''}`);
  },
  dispatchPartUnit: (uid: string, data: any) =>
    apiRequest(`/part-units/${encodeURIComponent(uid)}/dispatch`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  getOutstandingDispatches: (uid: string) =>
    apiRequest(`/part-units/${encodeURIComponent(uid)}/outstanding-dispatches`),
  returnPartUnit: (uid: string, data: any) =>
    apiRequest(`/part-units/${encodeURIComponent(uid)}/return`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  updatePartUnitLifecycle: (uid: string, data: any) =>
    apiRequest(`/part-units/${encodeURIComponent(uid)}/lifecycle`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  getLabelPrintHistory: (uid: string) =>
    apiRequest(`/part-units/${encodeURIComponent(uid)}/label-history`),
  openLabelPdf: async (
    uid: string,
    params?: { code_type?: string; reason?: string; width_mm?: number; height_mm?: number }
  ) => {
    const qs = new URLSearchParams();
    if (params?.code_type) qs.append('code_type', params.code_type);
    if (params?.reason) qs.append('reason', params.reason);
    if (params?.width_mm) qs.append('width_mm', String(params.width_mm));
    if (params?.height_mm) qs.append('height_mm', String(params.height_mm));
    const url = await fetchAuthorizedBlobUrl(`/part-units/${encodeURIComponent(uid)}/label.pdf?${qs.toString()}`);
    window.open(url, '_blank');
    return url;
  },
  getQrPreviewUrl: (uid: string) => fetchAuthorizedBlobUrl(`/part-units/${encodeURIComponent(uid)}/qr.png`),

  // Attachments
  getAttachments: (entityType?: string, entityId?: string) => {
    const qs = new URLSearchParams();
    if (entityType) qs.append('entity_type', entityType);
    if (entityId) qs.append('entity_id', entityId);
    const query = qs.toString();
    return apiRequest(`/attachments${query ? `?${query}` : ''}`);
  },
  uploadAttachment: (file: File, entityType: string, entityId: string, docType = 'photo') => {
    const fd = new FormData();
    fd.append('file', file);
    fd.append('entity_type', entityType);
    fd.append('entity_id', entityId);
    fd.append('doc_type', docType);
    return apiRequest('/attachments/upload', { method: 'POST', body: fd });
  },

  // Authorized Downloads (Challan PDF & Reports)
  openOutwardChallanPdf: async (dcId: string) => {
    const url = await fetchAuthorizedBlobUrl(`/outward-dcs/${encodeURIComponent(dcId)}/challan.pdf`);
    window.open(url, '_blank');
    return url;
  },
  exportReport: async (reportType: string, format: 'csv' | 'xlsx' | 'pdf') => {
    const url = await fetchAuthorizedBlobUrl(
      `/reports/export?report_type=${encodeURIComponent(reportType)}&format=${encodeURIComponent(format)}`
    );
    const a = document.createElement('a');
    a.href = url;
    a.download = `parttrace_${reportType}_${new Date().toISOString().slice(0, 10)}.${format}`;
    a.click();
    return url;
  },

  // QR Verification
  verifyQrCode: (qrPayload: string) =>
    apiRequest('/scans/verify-code', { method: 'POST', body: JSON.stringify({ qr_payload: qrPayload }) }),

  // Inward DCs
  getInwardDCs: (params?: { status?: string; vendor_id?: string; location_id?: string; search?: string }) => {
    const qs = new URLSearchParams();
    if (params?.status) qs.append('status', params.status);
    if (params?.vendor_id) qs.append('vendor_id', params.vendor_id);
    if (params?.location_id) qs.append('location_id', params.location_id);
    if (params?.search) qs.append('search', params.search);
    return apiRequest(`/inward-dcs?${qs.toString()}`);
  },
  getInwardDC: (id: string) =>
    apiRequest(`/inward-dcs/${encodeURIComponent(id)}`),
  createInwardDC: (data: any) =>
    apiRequest('/inward-dcs', { method: 'POST', body: JSON.stringify(data) }),
  recordInwardReceipt: (dcId: string, data: any) =>
    apiRequest(`/inward-dcs/${encodeURIComponent(dcId)}/receipts`, { method: 'POST', body: JSON.stringify(data) }),

  // Outward DCs
  getOutwardDCs: (params?: { status?: string; vendor_id?: string; from_location_id?: string; search?: string }) => {
    const qs = new URLSearchParams();
    if (params?.status) qs.append('status', params.status);
    if (params?.vendor_id) qs.append('vendor_id', params.vendor_id);
    if (params?.from_location_id) qs.append('from_location_id', params.from_location_id);
    if (params?.search) qs.append('search', params.search);
    return apiRequest(`/outward-dcs?${qs.toString()}`);
  },
  getOutwardDC: (id: string) =>
    apiRequest(`/outward-dcs/${encodeURIComponent(id)}`),
  createOutwardDC: (data: any) =>
    apiRequest('/outward-dcs', { method: 'POST', body: JSON.stringify(data) }),
  getEligibleUnits: (catalogId: string, fromLocationId: string) =>
    apiRequest(`/outward-dcs/eligible-units/${encodeURIComponent(catalogId)}?from_location_id=${encodeURIComponent(fromLocationId)}`),
  allocateOutwardUnit: (dcId: string, data: any) =>
    apiRequest(`/outward-dcs/${encodeURIComponent(dcId)}/allocations`, { method: 'POST', body: JSON.stringify(data) }),

  // Stock Movements Ledger
  getStockMovements: (params?: { movement_type?: string; part_unit_id?: string; location_id?: string; sort?: 'asc' | 'desc' }) => {
    const qs = new URLSearchParams();
    if (params?.movement_type) qs.append('movement_type', params.movement_type);
    if (params?.part_unit_id) qs.append('part_unit_id', params.part_unit_id);
    if (params?.location_id) qs.append('location_id', params.location_id);
    if (params?.sort) qs.append('sort', params.sort);
    return apiRequest(`/stock-movements?${qs.toString()}`);
  },
  getStockSummary: () =>
    apiRequest('/stock-movements/summary')
};
