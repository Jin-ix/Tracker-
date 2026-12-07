const API_BASE = '/api';

import type {
  User,
  UserActivityLogItem,
  UserDirectoryStats,
  BulkCodeType,
  BulkQrPreviewResponse,
  BulkLabelSheetPdfPayload,
} from '../types';

const CSRF_COOKIE = 'tracker_csrf';
const CSRF_HEADER = 'X-CSRF-Token';
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Read the CSRF double-submit cookie. The session itself lives in an HttpOnly cookie that
 * JavaScript can never read; no credential is stored in localStorage or sessionStorage.
 */
function readCsrfToken(): string | null {
  const match = document.cookie.split('; ').find((part) => part.startsWith(`${CSRF_COOKIE}=`));
  return match ? decodeURIComponent(match.split('=').slice(1).join('=')) : null;
}

/** True when the server rejected the request because a mandatory password change is outstanding. */
export function isPasswordChangeRequired(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as any).status === 403 &&
    (error as any).detail === 'PASSWORD_CHANGE_REQUIRED'
  );
}

export async function apiRequest<T = any>(
  endpoint: string,
  options: RequestInit = {}
): Promise<T> {
  const method = (options.method || 'GET').toUpperCase();
  const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;
  const headers: Record<string, string> = {
    ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
    ...(options.headers as Record<string, string> || {}),
  };

  // Every mutating request proves that the page itself initiated it (CSRF double-submit).
  if (!SAFE_METHODS.has(method)) {
    const csrf = readCsrfToken();
    if (csrf && !(CSRF_HEADER in headers)) headers[CSRF_HEADER] = csrf;
  }

  const response = await fetch(`${API_BASE}${endpoint}`, {
    ...options,
    headers,
    credentials: 'same-origin',
  });

  if (response.status === 401) {
    // The session is missing, expired or was revoked: drop any cached profile and return
    // to the sign-in page (a full navigation also clears in-memory state).
    try {
      localStorage.removeItem('user');
    } catch (e) {}
    const path = window.location.pathname;
    const publicPages = [
      '/',
      '/login',
      '/register',
      '/scan/login',
      '/reset-password',
      '/account-suspended',
    ];
    if (!publicPages.includes(path)) {
      window.location.href = '/login';
    }
    const errPayload = await response.json().catch(() => null);
    const errDetail = errPayload?.detail ?? errPayload?.message;
    const errCode = typeof errDetail === 'object' && errDetail !== null ? errDetail.code : undefined;
    const errMessage =
      typeof errDetail === 'object' && errDetail !== null && errDetail.message
        ? errDetail.message
        : typeof errDetail === 'string'
        ? errDetail
        : 'Your session has ended. Please sign in again.';
    const error: any = new Error(errMessage);
    error.status = 401;
    error.code = errCode;
    error.detail = errDetail;
    throw error;
  }

  if (!response.ok) {
    let errorMsg = `Request failed (HTTP ${response.status})`;
    let detail: any = undefined;
    try {
      const err = await response.json();
      detail = err.detail ?? err.message;
      if (typeof detail === 'string') {
        errorMsg = detail;
      } else if (Array.isArray(detail)) {
        errorMsg = detail.map((d: any) => d.msg).filter(Boolean).join('; ') || errorMsg;
      } else if (detail && typeof detail === 'object') {
        // Password-policy and structured status errors arrive as { code, message, ... }.
        errorMsg = [detail.message, ...(detail.violations || [])].filter(Boolean).join(' ') || errorMsg;
      }
    } catch (e) {}
    const error: any = new Error(errorMsg);
    error.status = response.status;
    error.detail = detail;
    if (detail && typeof detail === 'object' && detail.code) error.code = detail.code;
    throw error;
  }

  const contentType = response.headers.get('content-type');
  if (contentType && contentType.includes('application/json')) {
    return response.json();
  }
  return response as any;
}

/** Fetch a binary resource (images, exports) with the current session and wrap it in an object URL. */
export async function fetchAuthorizedBlobUrl(endpoint: string): Promise<string> {
  const res = await fetch(`${API_BASE}${endpoint}`, { credentials: 'same-origin' });
  if (!res.ok) {
    const err = await res.json().catch(() => null);
    const error: any = new Error(err?.detail || `HTTP Error ${res.status}`);
    error.status = res.status;
    throw error;
  }
  const blob = await res.blob();
  return window.URL.createObjectURL(blob);
}

/**
 * Open a server-generated PDF in a new tab. The request carries the session cookie, so the
 * document is delivered only to a signed-in user.
 */
export function openAuthorizedPdf(endpoint: string): void {
  window.open(`${API_BASE}${endpoint}`, '_blank', 'noopener');
}

/**
 * POST a JSON payload and download the binary response (e.g. multi-page QR label PDF sheet).
 * Sends the same-origin session cookie and CSRF header just like apiRequest.
 */
export async function postAuthorizedBlob(endpoint: string, body: unknown): Promise<{ blob: Blob; filename?: string }> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const csrf = readCsrfToken();
  if (csrf) {
    headers[CSRF_HEADER] = csrf;
  }
  const response = await fetch(`${API_BASE}${endpoint}`, {
    method: 'POST',
    credentials: 'same-origin',
    headers,
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    const err = await response.json().catch(() => null);
    const error: any = new Error(err?.detail || `HTTP Error ${response.status}`);
    error.status = response.status;
    error.detail = err?.detail;
    throw error;
  }
  const blob = await response.blob();
  const disposition = response.headers.get('content-disposition') || '';
  const match = disposition.match(/filename=([^;]+)/i);
  const filename = match ? match[1].replace(/["']/g, '').trim() : undefined;
  return { blob, filename };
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
  updateBusinessParty: (id: string, data: any) =>
    apiRequest(`/business-parties/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(data) }),

  // Part Catalog
  getPartCatalog: (params?: { search?: string }) => {
    const qs = new URLSearchParams();
    if (params?.search) qs.append('search', params.search);
    return apiRequest(`/part-catalog?${qs.toString()}`);
  },
  createPartCatalog: (data: any) =>
    apiRequest('/part-catalog', { method: 'POST', body: JSON.stringify(data) }),
  updatePartCatalog: (id: string, data: any) =>
    apiRequest(`/part-catalog/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(data) }),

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
    openAuthorizedPdf(`/part-units/${encodeURIComponent(uid)}/label.pdf?${qs.toString()}`);
  },
  getQrPreviewUrl: (uid: string) => fetchAuthorizedBlobUrl(`/part-units/${encodeURIComponent(uid)}/qr.png`),
  previewBulkQrLabels: (uids: string[], codeType: BulkCodeType = 'QR'): Promise<BulkQrPreviewResponse> =>
    apiRequest('/part-units/bulk-labels/preview', {
      method: 'POST',
      body: JSON.stringify({ uids, code_type: codeType }),
    }),
  recordBulkPrintAudit: (payload: {
    uids: string[];
    code_type: BulkCodeType;
    label_format?: string;
    operation_type?: 'browser_print' | 'pdf_download';
    reason?: string;
  }) =>
    apiRequest('/part-units/bulk-labels/audit', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  downloadBulkLabelSheetPdf: (payload: BulkLabelSheetPdfPayload) =>
    postAuthorizedBlob('/part-units/bulk-label-sheet.pdf', payload),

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
  getOutwardChallanPdfBlobUrl: (dcId: string) =>
    fetchAuthorizedBlobUrl(`/outward-dcs/${encodeURIComponent(dcId)}/challan.pdf`),
  openOutwardChallanPdf: async (dcId: string) => {
    openAuthorizedPdf(`/outward-dcs/${encodeURIComponent(dcId)}/challan.pdf`);
  },
  getReportPreview: (
    reportType: string,
    filters?: { date_from?: string; date_to?: string; location_id?: string }
  ) => {
    const qs = new URLSearchParams({ report_type: reportType, format: 'json' });
    if (filters?.date_from) qs.append('date_from', filters.date_from);
    if (filters?.date_to) qs.append('date_to', filters.date_to);
    if (filters?.location_id) qs.append('location_id', filters.location_id);
    return apiRequest(`/reports/export?${qs.toString()}`);
  },
  getReportPdfBlobUrl: (
    reportType: string,
    filters?: { date_from?: string; date_to?: string; location_id?: string }
  ) => {
    const qs = new URLSearchParams({ report_type: reportType, format: 'pdf' });
    if (filters?.date_from) qs.append('date_from', filters.date_from);
    if (filters?.date_to) qs.append('date_to', filters.date_to);
    if (filters?.location_id) qs.append('location_id', filters.location_id);
    return fetchAuthorizedBlobUrl(`/reports/export?${qs.toString()}`);
  },
  exportReport: async (
    reportType: string,
    format: 'csv' | 'xlsx' | 'pdf',
    filters?: { date_from?: string; date_to?: string; location_id?: string }
  ) => {
    const qs = new URLSearchParams({ report_type: reportType, format });
    if (filters?.date_from) qs.append('date_from', filters.date_from);
    if (filters?.date_to) qs.append('date_to', filters.date_to);
    if (filters?.location_id) qs.append('location_id', filters.location_id);
    const url = await fetchAuthorizedBlobUrl(`/reports/export?${qs.toString()}`);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tracker_${reportType}_${new Date().toISOString().slice(0, 10)}.${format}`;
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

// ── ACCOUNT & SESSION API ───────────────────────────────────────────
export const authApi = {
  adminCount: () =>
    apiRequest<{ admin_count: number; admin_limit: number; admin_registration_available: boolean }>('/auth/admin-count'),
  register: (payload: {
    full_name: string;
    email: string;
    phone: string;
    password: string;
    confirm_password: string;
    designation: string;
    work_location: string;
    role: 'admin' | 'operator' | 'viewer';
    company_name?: string;
    department?: string;
    employee_id?: string;
    company_responsibility?: string;
  }) =>
    apiRequest<{
      user: User;
      role: string;
      account_status: 'active';
      message: string;
    }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  login: (username: string, password: string) =>
    apiRequest<{ user: User; must_change_password: boolean }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    }),
  me: () => apiRequest<User>('/auth/me'),
  getProfile: () =>
    apiRequest<{
      user: User;
      permissions: Array<{ permission: string; description: string }>;
    }>('/auth/profile'),
  updateProfile: (payload: {
    full_name?: string;
    phone?: string;
    department?: string;
    designation?: string;
    company_responsibility?: string;
    work_location?: string;
  }) =>
    apiRequest<User>('/auth/profile', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  logout: () => apiRequest('/auth/logout', { method: 'POST' }),
  changePassword: (currentPassword: string, newPassword: string) =>
    apiRequest('/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ current_password: currentPassword, new_password: newPassword }),
    }),
  forgotPassword: (username: string) =>
    apiRequest<{ message: string }>('/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ username }),
    }),
  resetPassword: (token: string, newPassword: string) =>
    apiRequest('/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({ token, new_password: newPassword }),
    }),
};

// ── ADMINISTRATOR: USER DIRECTORY, ACTIVITY & SECURITY ────────────────
export const usersAdminApi = {
  getDirectory: (params?: { search?: string; role?: string; status?: string; department?: string; skip?: number; limit?: number }) => {
    const qs = new URLSearchParams();
    if (params?.search) qs.append('search', params.search);
    if (params?.role) qs.append('role', params.role);
    if (params?.status) qs.append('status', params.status);
    if (params?.department) qs.append('department', params.department);
    if (params?.skip !== undefined) qs.append('skip', String(params.skip));
    if (params?.limit !== undefined) qs.append('limit', String(params.limit));
    const query = qs.toString();
    return apiRequest<{ total: number; items: User[]; stats: UserDirectoryStats; departments: string[] }>(
      `/users/directory${query ? `?${query}` : ''}`
    );
  },
  getAdminCount: () =>
    apiRequest<{ admin_count: number; admin_limit: number; available: boolean }>('/users/admin-count'),
  getUserDetail: (userId: string) =>
    apiRequest<{ user: User; recent_activity: UserActivityLogItem[] }>(
      `/users/${encodeURIComponent(userId)}`
    ),
  suspendUser: (userId: string) =>
    apiRequest<{ message: string; user: User }>(`/users/${encodeURIComponent(userId)}/suspend`, { method: 'POST' }),
  activateUser: (userId: string) =>
    apiRequest<{ message: string; user: User }>(`/users/${encodeURIComponent(userId)}/activate`, { method: 'POST' }),
  getActivityLogs: (params?: { user_id?: string; module?: string; action?: string; skip?: number; limit?: number }) => {
    const qs = new URLSearchParams();
    if (params?.user_id) qs.append('user_id', params.user_id);
    if (params?.module) qs.append('module', params.module);
    if (params?.action) qs.append('action', params.action);
    if (params?.skip !== undefined) qs.append('skip', String(params.skip));
    if (params?.limit !== undefined) qs.append('limit', String(params.limit));
    const query = qs.toString();
    return apiRequest<{ total: number; items: UserActivityLogItem[] }>(
      `/users/activity-logs${query ? `?${query}` : ''}`
    );
  },
  getRolePermissions: () =>
    apiRequest<Record<string, Array<{ permission: string; description: string }>>>('/users/role-permissions'),
};

// ── ADMINISTRATOR: USER ACCOUNT RECOVERY & SECURITY LOG ──────────────
export const securityApi = {
  issuePasswordReset: (userId: string) =>
    apiRequest<{ reset_token: string; expires_in_minutes: number; message: string }>(
      `/users/${encodeURIComponent(userId)}/password-reset`,
      { method: 'POST' }
    ),
  unlockAccount: (userId: string) =>
    apiRequest(`/users/${encodeURIComponent(userId)}/unlock`, { method: 'POST' }),
  getSecurityEvents: (params?: { event_type?: string; outcome?: string; username?: string; date_from?: string; date_to?: string; skip?: number; limit?: number }) => {
    const qs = new URLSearchParams();
    if (params?.event_type) qs.append('event_type', params.event_type);
    if (params?.outcome) qs.append('outcome', params.outcome);
    if (params?.username) qs.append('username', params.username);
    if (params?.date_from) qs.append('date_from', params.date_from);
    if (params?.date_to) qs.append('date_to', params.date_to);
    if (params?.skip) qs.append('skip', String(params.skip));
    if (params?.limit) qs.append('limit', String(params.limit));
    const query = qs.toString();
    return apiRequest(`/security/events${query ? `?${query}` : ''}`);
  },
  getSecurityEventTypes: () => apiRequest('/security/event-types'),
  getLoginActivity: (limit = 25) => apiRequest(`/security/login-activity?limit=${limit}`),
};
