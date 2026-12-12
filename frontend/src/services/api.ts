import axios, { AxiosInstance } from 'axios';

// Base URL configured via environment variable (default: API Gateway at http://localhost:8080)
export const API_BASE_URL: string = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:8080';

/**
 * Resolve relative API paths (e.g. /api/costs/receipts/...) against API_BASE_URL
 * while leaving absolute, blob, data, and local static sample-receipt URLs untouched.
 * Also maps legacy broken Unsplash sample receipt URLs to local static receipts.
 */
export const resolveApiUrl = (url?: string | null): string => {
  if (!url) return '';
  const trimmed = url.trim();
  if (!trimmed) return '';
  if (trimmed.includes('photo-1554415707-9e4466bfe0dc')) {
    return '/sample-receipts/fuel-petrolimex.svg';
  }
  if (trimmed.includes('photo-1486006920555-c77dce18193b')) {
    return '/sample-receipts/maintenance-garage.svg';
  }
  if (trimmed.startsWith('/sample-receipts/')) {
    return trimmed;
  }
  if (/^(https?:\/\/|blob:|data:)/i.test(trimmed)) {
    return trimmed;
  }
  const base = API_BASE_URL.replace(/\/+$/, '');
  const path = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  return `${base}${path}`;
};

export const apiClient: AxiosInstance = axios.create({
  baseURL: API_BASE_URL,
  timeout: 30000,
  headers: {
    'Content-Type': 'application/json',
    'Accept': 'application/json',
  },
});

// Request interceptor: attach Authorization Bearer token if present
apiClient.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('vms_auth_token');
    if (token && config.headers) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// Response interceptor: handle 401 Unauthorized globally
apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response && error.response.status === 401) {
      const currentPath = window.location.pathname;
      if (currentPath !== '/login') {
        localStorage.removeItem('vms_auth_token');
        localStorage.removeItem('vms_user');
        localStorage.setItem('vms_redirect_url', currentPath);
        window.location.href = '/login?session_expired=true';
      }
    }
    return Promise.reject(error);
  }
);

export default apiClient;
