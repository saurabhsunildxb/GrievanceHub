const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

async function request(path, options = {}) {
  const token = localStorage.getItem('gh_token');

  const headers = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...options.headers,
  };

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers,
  });

  const payload = await response.json().catch(() => ({}));

  if (!response.ok) {
    const error = new Error(payload.message || 'Request failed');
    error.status = response.status;
    error.errors = payload.errors || null;
    throw error;
  }

  return payload;
}

function buildQuery(params = {}) {
  const sp = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') {
      sp.set(k, String(v));
    }
  });
  const str = sp.toString();
  return str ? `?${str}` : '';
}

export const api = {
  getHealth: () => request('/health'),
  login: (credentials) =>
    request('/auth/login', {
      method: 'POST',
      body: JSON.stringify(credentials),
    }),
  getMe: () => request('/auth/me'),

  getPackages: () => request('/packages'),

  getAnalytics: () => request('/grievances/analytics'),
  checkDuplicates: (data) =>
    request('/grievances/check-duplicates', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  getGrievances: (params) => request(`/grievances${buildQuery(params)}`),
  getGrievance: (id) => request(`/grievances/${id}`),
  createGrievance: (data) =>
    request('/grievances', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  acknowledgeGrievance: (id, data = {}) =>
    request(`/grievances/${id}/acknowledge`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  startReview: (id, data = {}) =>
    request(`/grievances/${id}/start-review`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  requestInfo: (id, data) =>
    request(`/grievances/${id}/request-info`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  respondToInfo: (id, data) =>
    request(`/grievances/${id}/respond-info`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  addPublicResponse: (id, data) =>
    request(`/grievances/${id}/responses`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  resolveGrievance: (id, data) =>
    request(`/grievances/${id}/resolve`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  acceptResolution: (id, data = {}) =>
    request(`/grievances/${id}/accept`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  disputeResolution: (id, data) =>
    request(`/grievances/${id}/dispute`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  getInternalNotes: (id) => request(`/grievances/${id}/internal-notes`),
  addInternalNote: (id, data) =>
    request(`/grievances/${id}/internal-notes`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  // Notifications
  getNotifications: (params) => request(`/notifications${buildQuery(params)}`),
  markNotificationRead: (id) => request(`/notifications/${id}/read`, { method: 'PATCH' }),
  markAllNotificationsRead: () => request('/notifications/read-all', { method: 'PATCH' }),

  // Admin Management
  adminGetCompanies: () => request('/admin/companies'),
  adminGetUsers: () => request('/admin/users'),
  adminCreateUser: (data) =>
    request('/admin/users', { method: 'POST', body: JSON.stringify(data) }),
  adminUpdateUser: (id, data) =>
    request(`/admin/users/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),

  adminGetPackages: () => request('/admin/packages'),
  adminCreatePackage: (data) =>
    request('/admin/packages', { method: 'POST', body: JSON.stringify(data) }),
  adminUpdatePackage: (id, data) =>
    request(`/admin/packages/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),

  adminGetHolidays: () => request('/admin/holidays'),
  adminCreateHoliday: (data) =>
    request('/admin/holidays', { method: 'POST', body: JSON.stringify(data) }),
  adminUpdateHoliday: (id, data) =>
    request(`/admin/holidays/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  adminDeleteHoliday: (id) => request(`/admin/holidays/${id}`, { method: 'DELETE' }),

  adminGetRoutingRules: () => request('/admin/routing-rules'),
  adminCreateRoutingRule: (data) =>
    request('/admin/routing-rules', { method: 'POST', body: JSON.stringify(data) }),
  adminUpdateRoutingRule: (id, data) =>
    request(`/admin/routing-rules/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),

  adminGetSchedulerStatus: () => request('/admin/scheduler/status'),
  adminRunScheduler: () => request('/admin/scheduler/run', { method: 'POST' }),

  adminGetTestClock: () => request('/admin/test-clock'),
  adminSetTestClock: (effectiveNow) =>
    request('/admin/test-clock', {
      method: 'POST',
      body: JSON.stringify({ effectiveNow }),
    }),
  adminResetTestClock: () => request('/admin/test-clock/reset', { method: 'POST' }),
};
