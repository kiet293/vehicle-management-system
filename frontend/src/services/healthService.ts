import axios from 'axios';
import { HealthCheckResponse, ServiceHealth } from '../types/common';

const API_BASE_URL: string = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:8080';

export const checkServiceHealth = async (port: number): Promise<ServiceHealth> => {
  const startTime = Date.now();
  const url =
    port === 8080
      ? `${API_BASE_URL}/actuator/health`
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
