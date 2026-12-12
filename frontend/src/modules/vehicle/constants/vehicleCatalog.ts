import { VehicleType } from '../../../types';

export interface VehicleModelMeta {
  name: string;
  vehicleType?: VehicleType;
  seatCapacity?: number;
}

export const DEFAULT_VEHICLE_CATALOG: Record<string, VehicleModelMeta[]> = {
  Toyota: [
    { name: 'Camry 2.5Q', vehicleType: 'SEDAN', seatCapacity: 5 },
    { name: 'Vios', vehicleType: 'SEDAN', seatCapacity: 5 },
    { name: 'Corolla Altis', vehicleType: 'SEDAN', seatCapacity: 5 },
    { name: 'Corolla Cross', vehicleType: 'SUV', seatCapacity: 5 },
    { name: 'Fortuner', vehicleType: 'SUV', seatCapacity: 7 },
    { name: 'Innova Cross', vehicleType: 'SUV', seatCapacity: 7 },
    { name: 'Veloz Cross', vehicleType: 'SUV', seatCapacity: 7 },
    { name: 'Land Cruiser Prado', vehicleType: 'SUV', seatCapacity: 7 },
    { name: 'Hilux', vehicleType: 'PICKUP', seatCapacity: 5 },
    { name: 'Hiace', vehicleType: 'VAN', seatCapacity: 15 },
  ],
  VinFast: [
    { name: 'VF 3', vehicleType: 'SUV', seatCapacity: 4 },
    { name: 'VF 5 Plus', vehicleType: 'SUV', seatCapacity: 5 },
    { name: 'VF 6', vehicleType: 'SUV', seatCapacity: 5 },
    { name: 'VF 7', vehicleType: 'SUV', seatCapacity: 5 },
    { name: 'VF 8 Plus', vehicleType: 'SUV', seatCapacity: 5 },
    { name: 'VF 9', vehicleType: 'SUV', seatCapacity: 7 },
    { name: 'VF e34', vehicleType: 'SUV', seatCapacity: 5 },
    { name: 'Limo Green', vehicleType: 'SUV', seatCapacity: 7 },
  ],
  Hyundai: [
    { name: 'Grand i10', vehicleType: 'SEDAN', seatCapacity: 5 },
    { name: 'Accent', vehicleType: 'SEDAN', seatCapacity: 5 },
    { name: 'Elantra', vehicleType: 'SEDAN', seatCapacity: 5 },
    { name: 'Creta', vehicleType: 'SUV', seatCapacity: 5 },
    { name: 'Tucson', vehicleType: 'SUV', seatCapacity: 5 },
    { name: 'SantaFe Calligraphy', vehicleType: 'SUV', seatCapacity: 7 },
    { name: 'Palisade', vehicleType: 'SUV', seatCapacity: 7 },
    { name: 'Custin', vehicleType: 'VAN', seatCapacity: 7 },
    { name: 'Solati', vehicleType: 'VAN', seatCapacity: 16 },
    { name: 'Porter H150', vehicleType: 'TRUCK', seatCapacity: 3 },
  ],
  Kia: [
    { name: 'Morning', vehicleType: 'SEDAN', seatCapacity: 5 },
    { name: 'Soluto', vehicleType: 'SEDAN', seatCapacity: 5 },
    { name: 'K3', vehicleType: 'SEDAN', seatCapacity: 5 },
    { name: 'K5', vehicleType: 'SEDAN', seatCapacity: 5 },
    { name: 'Sonet', vehicleType: 'SUV', seatCapacity: 5 },
    { name: 'Seltos', vehicleType: 'SUV', seatCapacity: 5 },
    { name: 'Sportage', vehicleType: 'SUV', seatCapacity: 5 },
    { name: 'Sorento', vehicleType: 'SUV', seatCapacity: 7 },
    { name: 'Carnival', vehicleType: 'VAN', seatCapacity: 7 },
  ],
  Mazda: [
    { name: 'Mazda2', vehicleType: 'SEDAN', seatCapacity: 5 },
    { name: 'Mazda3', vehicleType: 'SEDAN', seatCapacity: 5 },
    { name: 'Mazda6', vehicleType: 'SEDAN', seatCapacity: 5 },
    { name: 'CX-3', vehicleType: 'SUV', seatCapacity: 5 },
    { name: 'CX-30', vehicleType: 'SUV', seatCapacity: 5 },
    { name: 'CX-5', vehicleType: 'SUV', seatCapacity: 5 },
    { name: 'CX-8', vehicleType: 'SUV', seatCapacity: 7 },
    { name: 'BT-50', vehicleType: 'PICKUP', seatCapacity: 5 },
  ],
  Ford: [
    { name: 'Territory', vehicleType: 'SUV', seatCapacity: 5 },
    { name: 'Everest', vehicleType: 'SUV', seatCapacity: 7 },
    { name: 'Explorer', vehicleType: 'SUV', seatCapacity: 7 },
    { name: 'Ranger Wildtrak', vehicleType: 'PICKUP', seatCapacity: 5 },
    { name: 'Ranger Raptor', vehicleType: 'PICKUP', seatCapacity: 5 },
    { name: 'Transit Luxury', vehicleType: 'VAN', seatCapacity: 16 },
  ],
  Honda: [
    { name: 'City', vehicleType: 'SEDAN', seatCapacity: 5 },
    { name: 'Civic', vehicleType: 'SEDAN', seatCapacity: 5 },
    { name: 'Accord', vehicleType: 'SEDAN', seatCapacity: 5 },
    { name: 'HR-V', vehicleType: 'SUV', seatCapacity: 5 },
    { name: 'BR-V', vehicleType: 'SUV', seatCapacity: 7 },
    { name: 'CR-V', vehicleType: 'SUV', seatCapacity: 7 },
  ],
  Mitsubishi: [
    { name: 'Attrage', vehicleType: 'SEDAN', seatCapacity: 5 },
    { name: 'Xpander', vehicleType: 'SUV', seatCapacity: 7 },
    { name: 'Xpander Cross', vehicleType: 'SUV', seatCapacity: 7 },
    { name: 'Xforce', vehicleType: 'SUV', seatCapacity: 5 },
    { name: 'Outlander', vehicleType: 'SUV', seatCapacity: 7 },
    { name: 'Pajero Sport', vehicleType: 'SUV', seatCapacity: 7 },
    { name: 'Triton', vehicleType: 'PICKUP', seatCapacity: 5 },
  ],
  'Mercedes-Benz': [
    { name: 'C200 Avantgarde', vehicleType: 'SEDAN', seatCapacity: 5 },
    { name: 'C300 AMG', vehicleType: 'SEDAN', seatCapacity: 5 },
    { name: 'E200 Exclusive', vehicleType: 'SEDAN', seatCapacity: 5 },
    { name: 'E300 AMG', vehicleType: 'SEDAN', seatCapacity: 5 },
    { name: 'S450 Luxury', vehicleType: 'SEDAN', seatCapacity: 5 },
    { name: 'GLC 200', vehicleType: 'SUV', seatCapacity: 5 },
    { name: 'GLC 300', vehicleType: 'SUV', seatCapacity: 5 },
    { name: 'V250 Luxury', vehicleType: 'VAN', seatCapacity: 7 },
    { name: 'Sprinter', vehicleType: 'VAN', seatCapacity: 16 },
  ],
  Isuzu: [
    { name: 'D-Max', vehicleType: 'PICKUP', seatCapacity: 5 },
    { name: 'mu-X', vehicleType: 'SUV', seatCapacity: 7 },
    { name: 'QKR 270', vehicleType: 'TRUCK', seatCapacity: 3 },
    { name: 'NQR 550', vehicleType: 'TRUCK', seatCapacity: 3 },
    { name: 'FVR 900', vehicleType: 'TRUCK', seatCapacity: 3 },
  ],
  BMW: [
    { name: '320i', vehicleType: 'SEDAN', seatCapacity: 5 },
    { name: '330i', vehicleType: 'SEDAN', seatCapacity: 5 },
    { name: '520i', vehicleType: 'SEDAN', seatCapacity: 5 },
    { name: '530i', vehicleType: 'SEDAN', seatCapacity: 5 },
    { name: 'X3', vehicleType: 'SUV', seatCapacity: 5 },
    { name: 'X5', vehicleType: 'SUV', seatCapacity: 7 },
  ],
  Lexus: [
    { name: 'ES 250', vehicleType: 'SEDAN', seatCapacity: 5 },
    { name: 'NX 350h', vehicleType: 'SUV', seatCapacity: 5 },
    { name: 'RX 350', vehicleType: 'SUV', seatCapacity: 5 },
    { name: 'GX 550', vehicleType: 'SUV', seatCapacity: 7 },
    { name: 'LX 600', vehicleType: 'SUV', seatCapacity: 7 },
    { name: 'LM 500h', vehicleType: 'VAN', seatCapacity: 7 },
  ],
};

const CUSTOM_CATALOG_STORAGE_KEY = 'vms_custom_vehicle_catalog';

export type VehicleCatalogMap = Record<string, VehicleModelMeta[]>;

export function loadMergedVehicleCatalog(): VehicleCatalogMap {
  const merged: VehicleCatalogMap = {};
  for (const [brand, models] of Object.entries(DEFAULT_VEHICLE_CATALOG)) {
    merged[brand] = [...models];
  }

  try {
    const raw = localStorage.getItem(CUSTOM_CATALOG_STORAGE_KEY);
    if (!raw) return merged;
    const custom = JSON.parse(raw) as Record<string, string[]>;
    for (const [brand, modelNames] of Object.entries(custom)) {
      const cleanBrand = brand.trim();
      if (!cleanBrand) continue;
      if (!merged[cleanBrand]) {
        merged[cleanBrand] = [];
      }
      const existingNames = new Set(merged[cleanBrand].map((m) => m.name.toLowerCase()));
      for (const name of modelNames || []) {
        const cleanName = name.trim();
        if (cleanName && !existingNames.has(cleanName.toLowerCase())) {
          merged[cleanBrand].push({ name: cleanName });
          existingNames.add(cleanName.toLowerCase());
        }
      }
    }
  } catch {
    // Ignore malformed localStorage entries
  }

  return merged;
}

export function saveCustomCatalogEntry(brand: string, model?: string): VehicleCatalogMap {
  const cleanBrand = brand.trim();
  const cleanModel = model?.trim();

  try {
    const raw = localStorage.getItem(CUSTOM_CATALOG_STORAGE_KEY);
    const custom: Record<string, string[]> = raw ? JSON.parse(raw) : {};
    if (cleanBrand) {
      if (!Array.isArray(custom[cleanBrand])) {
        custom[cleanBrand] = [];
      }
      if (cleanModel && !custom[cleanBrand].some((m) => m.toLowerCase() === cleanModel.toLowerCase())) {
        custom[cleanBrand].push(cleanModel);
      }
    }
    localStorage.setItem(CUSTOM_CATALOG_STORAGE_KEY, JSON.stringify(custom));
  } catch {
    // Ignore storage write errors
  }

  return loadMergedVehicleCatalog();
}
