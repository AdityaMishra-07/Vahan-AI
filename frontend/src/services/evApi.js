import apiClient, { API_BASE_URL } from './apiClient';

export const getBackendOrigin = () => API_BASE_URL.replace(/\/api\/?$/, '');

export const buildVehiclePayload = (v, overrides = {}) => {
  if (!v) return overrides;
  const now = new Date();
  const startOfYear = new Date(now.getFullYear(), 0, 0);
  const dayOfYear = Math.floor((now - startOfYear) / 86400000);
  const mileage = v.mileage ?? v.distance_traveled ?? 0;

  return {
    vehicle_id: v.id,
    battery_voltage: v.battery_voltage,
    battery_temperature: v.battery_temperature,
    battery_health: v.battery_health,
    battery_current: v.battery_current ?? 45.0,
    motor_temperature: v.motor_temperature,
    motor_rpm: v.motor_rpm,
    motor_efficiency: v.motor_efficiency ?? 92.0,
    motor_health: v.motor_health,
    brake_temperature: v.brake_temperature,
    brake_pad_thickness: v.brake_pad_thickness ?? 8.5,
    brake_pressure: v.brake_pressure ?? 35.0,
    brake_health: v.brake_health,
    mileage,
    charge_cycles: v.charge_cycles,
    ambient_temperature: v.ambient_temperature ?? 25.0,
    daily_distance: v.daily_distance ?? 85.0,
    day_of_year: v.day_of_year ?? dayOfYear,
    month: v.month ?? now.getMonth() + 1,
    days_since_start: v.days_since_start ?? Math.round(mileage / 50),
    battery_health_rolling_7d: v.battery_health_rolling_7d ?? v.battery_health,
    battery_health_rolling_30d: v.battery_health_rolling_30d ?? v.battery_health,
    motor_health_rolling_7d: v.motor_health_rolling_7d ?? v.motor_health,
    motor_health_rolling_30d: v.motor_health_rolling_30d ?? v.motor_health,
    brake_health_rolling_7d: v.brake_health_rolling_7d ?? v.brake_health,
    brake_health_rolling_30d: v.brake_health_rolling_30d ?? v.brake_health,
    battery_degradation_rate: v.battery_degradation_rate ?? -0.05,
    motor_degradation_rate: v.motor_degradation_rate ?? -0.03,
    ...overrides,
  };
};

export const checkHealth = async () => {
  const { data } = await apiClient.get('/health');
  return data;
};

export const fetchVehicles = async () => {
  const { data } = await apiClient.get('/vehicles');
  return data;
};

export const fetchVehicleById = async (vehicleId) => {
  const { data } = await apiClient.get(`/vehicles/${encodeURIComponent(vehicleId)}`);
  return data;
};

export const addVehicle = async (payload) => {
  const { data } = await apiClient.post('/vehicles', payload);
  return data;
};

export const updateVehicleSensors = async (vehicleId, payload) => {
  const { data } = await apiClient.put(`/vehicles/${encodeURIComponent(vehicleId)}`, payload);
  return data;
};

export const fetchRandomVehicle = async ({ vehicleId, exclude } = {}) => {
  const params = {};
  if (vehicleId) params.vehicle_id = vehicleId;
  if (exclude) params.exclude = exclude;
  const { data } = await apiClient.get('/random-vehicle', { params });
  return data;
};

export const predictHealth = async (payload) => {
  const { data } = await apiClient.post('/predict', payload);
  return data;
};

export const getDashboardData = async (payload) => {
  const { data } = await apiClient.post('/dashboard-data', payload);
  return data;
};

export const fetchScenarios = async () => {
  const { data } = await apiClient.get('/scenarios');
  return data;
};

export const simulateDriving = async (payload) => {
  const { data } = await apiClient.post('/simulate', payload);
  return data;
};

export const estimateSavings = async (payload) => {
  const { data } = await apiClient.post('/savings-estimate', payload);
  return data;
};

export const fetchMlInfo = async () => {
  const { data } = await apiClient.get('/ml-info');
  return data;
};

export const sendChatMessage = async (message, vehicleData) => {
  const { data } = await apiClient.post('/chat', {
    message,
    vehicle_data: vehicleData,
  });
  return data;
};
