import axios from 'axios';
import { HealthCheckResponse, ServiceHealth } from '../types/common';

const API_BASE_URL: string = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:8080';

const HEALTH_PATH_BY_PORT: Record<number, string> = {
  8080: '/actuator/health',
  8081: '/actuator/user-service/health',
  8082: '/actuator/vehicle-service/health',
  8083: '/actuator/cost-service/health',
  8084: '/actuator/email-service/health',
  8085: '/actuator/report-service/health',
};

export const checkServiceHealth = async (port: number): Promise<ServiceHealth> => {
  const startTime = Date.now();
  const path = HEALTH_PATH_BY_PORT[port];
  const url = path
    ? `${API_BASE_URL}${path}`
    : `${window.location.protocol}//${window.location.hostname}:${port}/actuator/health`;

  try {
    const response = await axios.get<HealthCheckResponse>(url, {
      timeout: 3000,
    });
    const latency = Date.now() - startTime;
    return {
      status: response.data.status === 'UP' ? 'UP' : 'DOWN',
      responseTime: latency,
      lastChecked: new Date().toLocaleTimeString(),
    };
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : 'Unreachable';
    return {
      status: 'DOWN',
      lastChecked: new Date().toLocaleTimeString(),
      error: errorMsg,
    };
  }
};
