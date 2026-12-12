import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Car,
  User as UserIcon,
  Phone,
  Mail,
  FileText,
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ShieldAlert,
  UploadCloud,
  Image as ImageIcon,
  X,
  Plus,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import { Modal } from '../../../components/common/Modal';
import { Vehicle, VehicleType, VehicleStatus, User } from '../../../types';
import { CreateVehicleData, UpdateVehicleData } from '../services/vehicleService';
import { useToast } from '../../../context/ToastContext';
import { MAINTENANCE_INTERVAL_KM, formatPlate } from '../utils/vehicleFormat';
import {
  loadMergedVehicleCatalog,
  saveCustomCatalogEntry,
  VehicleCatalogMap,
} from '../constants/vehicleCatalog';
import {
  isCloudinaryConfigured,
  uploadImageToCloudinary,
  validateVehicleImageFile,
} from '../../../services/cloudinaryService';

const ADD_NEW_BRAND_VALUE = '__ADD_NEW_BRAND__';
const ADD_NEW_MODEL_VALUE = '__ADD_NEW_MODEL__';

interface VehicleFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  mode: 'CREATE' | 'EDIT';
  vehicle: Vehicle | null;
  onSubmit: (
    data: CreateVehicleData | UpdateVehicleData,
    driverId?: number | null,
    status?: VehicleStatus
  ) => Promise<void>;
  drivers?: User[];
  driversMap?: Record<number, User>;
}

const VEHICLE_TYPE_LABELS: Record<
  VehicleType,
  { long: string; short: string; defaultSeats: number }
> = {
  SEDAN: {
    long: 'Sedan (4-5 chỗ)',
    short: 'Sedan',
    defaultSeats: 5,
  },
  SUV: {
    long: 'SUV / Crossover (5-7 chỗ)',
    short: 'SUV',
    defaultSeats: 7,
  },
  PICKUP: {
    long: 'Xe bán tải (Pickup)',
    short: 'Pickup',
    defaultSeats: 5,
  },
  VAN: {
    long: 'Xe chở khách 16 chỗ (Van)',
    short: 'Van',
    defaultSeats: 16,
  },
  TRUCK: {
    long: 'Xe tải vận chuyển hàng (Truck)',
    short: 'Truck',
    defaultSeats: 3,
  },
};

const STATUS_OPTIONS: {
  value: VehicleStatus;
  label: string;
  badgeText: string;
  color: string;
  desc: string;
}[] = [
  {
    value: 'AVAILABLE',
    label: 'Sẵn sàng vận hành (Bình thường)',
    badgeText: 'SẴN SÀNG',
    color: '#10b981',
    desc: 'Xe đạt chuẩn an toàn kỹ thuật, sạch sẽ và sẵn sàng nhận lệnh điều động mới',
  },
  {
    value: 'IN_USE',
    label: 'Đang hoạt động / Đang sử dụng',
    badgeText: 'ĐANG CHẠY',
    color: '#06b6d4',
    desc: 'Xe đang thực hiện chuyến đi trên đường hoặc đã giao cho tài xế phụ trách',
  },
  {
    value: 'MAINTENANCE',
    label: 'Bảo dưỡng / Đang gặp sự cố kỹ thuật',
    badgeText: 'BẢO DƯỠNG / SỰ CỐ',
    color: '#f59e0b',
    desc: 'Xe đang sửa chữa, nằm xưởng hoặc quá hạn kiểm định (Có nút gửi mail sự cố cho chủ xe)',
  },
  {
    value: 'DECOMMISSIONED',
    label: 'Ngừng khai thác / Thanh lý',
    badgeText: 'NGỪNG KHAI THÁC',
    color: '#ef4444',
    desc: 'Xe hỏng hóc nặng hoặc hết hạn lưu hành, không còn hoạt động trong hạm đội',
  },
];

export const VehicleFormModal: React.FC<VehicleFormModalProps> = ({
  isOpen,
  onClose,
  mode,
  vehicle,
  onSubmit,
  drivers = [],
  driversMap = {},
}) => {
  const { showToast } = useToast();
  const isCreate = mode === 'CREATE';

  const [catalog, setCatalog] = useState<VehicleCatalogMap>(() => loadMergedVehicleCatalog());

  const [licensePlate, setLicensePlate] = useState('');
  const [brand, setBrand] = useState('');
  const [model, setModel] = useState('');
  const [isAddingBrand, setIsAddingBrand] = useState(false);
  const [newBrandInput, setNewBrandInput] = useState('');
  const [isAddingModel, setIsAddingModel] = useState(false);
  const [newModelInput, setNewModelInput] = useState('');

  const [vehicleType, setVehicleType] = useState<VehicleType>('SEDAN');
  const [seatCapacity, setSeatCapacity] = useState(5);
  const [manufactureYear, setManufactureYear] = useState(new Date().getFullYear());
  const [initialOdometer, setInitialOdometer] = useState(0);
  const [currentOdometer, setCurrentOdometer] = useState(0);
  const [lastMaintenanceOdometer, setLastMaintenanceOdometer] = useState(0);
  const [status, setStatus] = useState<VehicleStatus>('AVAILABLE');

  // Cloudinary image upload states
  const [imageUrl, setImageUrl] = useState('');
  const [localPreviewUrl, setLocalPreviewUrl] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [selectedDriverId, setSelectedDriverId] = useState<number | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const revokeLocalPreview = (url: string | null) => {
    if (url && url.startsWith('blob:')) {
      URL.revokeObjectURL(url);
    }
  };

  useEffect(() => {
    return () => {
      revokeLocalPreview(localPreviewUrl);
    };
  }, [localPreviewUrl]);

  useEffect(() => {
    if (!isOpen) return;

    const mergedCatalog = loadMergedVehicleCatalog();
    setIsAddingBrand(false);
    setNewBrandInput('');
    setIsAddingModel(false);
    setNewModelInput('');
    setUploadProgress(0);
    setIsUploadingImage(false);
    setUploadError(null);
    setSelectedFile(null);
    setIsDragOver(false);
    setLocalPreviewUrl((prev) => {
      revokeLocalPreview(prev);
      return null;
    });
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }

    if (isCreate || !vehicle) {
      setCatalog(mergedCatalog);
      setLicensePlate('');
      setBrand('');
      setModel('');
      setVehicleType('SEDAN');
      setSeatCapacity(5);
      setManufactureYear(new Date().getFullYear());
      setInitialOdometer(0);
      setCurrentOdometer(0);
      setLastMaintenanceOdometer(0);
      setStatus('AVAILABLE');
      setImageUrl('');
      setSelectedDriverId(null);
      return;
    }

    // Ensure existing vehicle's brand & model are always present in dropdown options when editing
    const updatedCatalog: VehicleCatalogMap = { ...mergedCatalog };
    const existingBrand = vehicle.brand?.trim();
    const existingModel = vehicle.model?.trim();
    if (existingBrand) {
      const modelsList = updatedCatalog[existingBrand] ? [...updatedCatalog[existingBrand]] : [];
      if (existingModel && !modelsList.some((m) => m.name.toLowerCase() === existingModel.toLowerCase())) {
        modelsList.unshift({ name: existingModel, vehicleType: vehicle.vehicleType, seatCapacity: vehicle.seatCapacity });
      }
      updatedCatalog[existingBrand] = modelsList;
    }

    setCatalog(updatedCatalog);
    setBrand(existingBrand || '');
    setModel(existingModel || '');
    setVehicleType(vehicle.vehicleType);
    setSeatCapacity(vehicle.seatCapacity);
    setManufactureYear(vehicle.manufactureYear);
    setCurrentOdometer(vehicle.currentOdometer);
    setLastMaintenanceOdometer(vehicle.lastMaintenanceOdometer);
    setStatus(vehicle.status);
    setImageUrl(vehicle.imageUrl || '');
    setSelectedDriverId(vehicle.assignedDriverId || null);
  }, [isOpen, mode, vehicle]);

  const brandOptions = useMemo(() => Object.keys(catalog), [catalog]);
  const modelOptions = useMemo(() => (brand ? catalog[brand] || [] : []), [catalog, brand]);

  const handleBrandChange = (value: string) => {
    if (value === ADD_NEW_BRAND_VALUE) {
      setIsAddingBrand(true);
      setNewBrandInput('');
      return;
    }
    setBrand(value);
    setModel('');
    setIsAddingBrand(false);
    setIsAddingModel(false);
    setNewModelInput('');
  };

  const handleConfirmAddBrand = () => {
    const clean = newBrandInput.trim();
    if (!clean) {
      showToast('error', 'Vui lòng nhập tên hãng xe mới');
      return;
    }
    const existingKey = brandOptions.find((b) => b.toLowerCase() === clean.toLowerCase());
    if (existingKey) {
      setBrand(existingKey);
      setModel('');
      setIsAddingBrand(false);
      setNewBrandInput('');
      showToast('info', `Đã chọn hãng xe "${existingKey}" có sẵn trong danh sách`);
      return;
    }
    const updated = saveCustomCatalogEntry(clean);
    setCatalog(updated);
    setBrand(clean);
    setModel('');
    setIsAddingBrand(false);
    setNewBrandInput('');
    setIsAddingModel(true);
    setNewModelInput('');
    showToast('success', `Đã thêm hãng xe "${clean}". Vui lòng thêm dòng xe cho hãng này.`);
  };

  const handleModelChange = (value: string) => {
    if (value === ADD_NEW_MODEL_VALUE) {
      setIsAddingModel(true);
      setNewModelInput('');
      return;
    }
    setModel(value);
    setIsAddingModel(false);

    if (isCreate && brand && value) {
      const meta = (catalog[brand] || []).find((m) => m.name === value);
      if (meta?.vehicleType) {
        setVehicleType(meta.vehicleType);
      }
      if (meta?.seatCapacity) {
        setSeatCapacity(meta.seatCapacity);
      }
    }
  };

  const handleConfirmAddModel = () => {
    const clean = newModelInput.trim();
    if (!brand) {
      showToast('error', 'Vui lòng chọn hãng xe trước');
      return;
    }
    if (!clean) {
      showToast('error', 'Vui lòng nhập tên dòng xe (Model)');
      return;
    }
    const updated = saveCustomCatalogEntry(brand, clean);
    setCatalog(updated);
    setModel(clean);
    setIsAddingModel(false);
    setNewModelInput('');
    showToast('success', `Đã thêm dòng xe "${clean}" vào hãng ${brand}`);
  };

  // Handle vehicle type change to suggest appropriate seats
  const handleTypeChange = (newType: VehicleType) => {
    setVehicleType(newType);
    setSeatCapacity(VEHICLE_TYPE_LABELS[newType].defaultSeats);
  };

  const runCloudinaryUpload = async (file: File) => {
    setIsUploadingImage(true);
    setUploadError(null);
    setUploadProgress(5);
    try {
      const result = await uploadImageToCloudinary(file, (percent) => {
        setUploadProgress(percent);
      });
      setImageUrl(result.secureUrl);
      setUploadProgress(100);
      showToast('success', 'Đã tải ảnh phương tiện lên Cloudinary thành công!');
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Tải ảnh lên Cloudinary thất bại.';
      setUploadError(message);
      setUploadProgress(0);
      setImageUrl('');
      showToast('error', message);
    } finally {
      setIsUploadingImage(false);
    }
  };

  const handleFilePicked = (file?: File | null) => {
    if (!file) return;
    const validationErr = validateVehicleImageFile(file);
    if (validationErr) {
      setUploadError(validationErr);
      showToast('error', validationErr);
      return;
    }

    const previewBlobUrl = URL.createObjectURL(file);
    setLocalPreviewUrl((prev) => {
      revokeLocalPreview(prev);
      return previewBlobUrl;
    });
    setSelectedFile(file);
    setImageUrl('');
    void runCloudinaryUpload(file);
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    handleFilePicked(file);
    e.target.value = '';
  };

  const handleDropFile = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);
    if (isUploadingImage) return;
    const file = e.dataTransfer.files?.[0];
    handleFilePicked(file);
  };

  const handleClearImage = () => {
    setLocalPreviewUrl((prev) => {
      revokeLocalPreview(prev);
      return null;
    });
    setSelectedFile(null);
    setImageUrl('');
    setUploadProgress(0);
    setUploadError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const displayPreviewSrc = localPreviewUrl || imageUrl;
  const cloudinaryReady = isCloudinaryConfigured();

  const selectedDriver = selectedDriverId
    ? drivers.find((d) => d.id === selectedDriverId) || driversMap[selectedDriverId]
    : null;

  // Validation warning for driver license class vs vehicle type
  const getLicenseWarning = () => {
    if (!selectedDriver) return null;
    const licenseClass = selectedDriver.driverLicenseClass?.toUpperCase();
    if (!licenseClass) return null;

    if (vehicleType === 'VAN' && seatCapacity > 9 && ['B1', 'B2', 'C'].includes(licenseClass)) {
      return `Tài xế có bằng hạng ${licenseClass}. Lưu ý: Xe chở khách trên 9 chỗ (Van 16 chỗ) theo luật giao thông yêu cầu bằng lái hạng D hoặc E.`;
    }
    if (vehicleType === 'TRUCK' && ['B1', 'B2'].includes(licenseClass)) {
      return `Tài xế có bằng hạng ${licenseClass}. Lưu ý: Xe tải chở hàng thương mại thường yêu cầu bằng lái hạng C trở lên.`;
    }
    return null;
  };

  const licenseWarning = getLicenseWarning();

  // Tính khoảng cách bảo dưỡng để cảnh báo tình trạng
  const effectiveOdo = isCreate ? initialOdometer : currentOdometer;
  const kmSinceMaintenance = Math.max(0, effectiveOdo - lastMaintenanceOdometer);
  const isMaintenanceOverdue = kmSinceMaintenance >= MAINTENANCE_INTERVAL_KM;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isCreate && !licensePlate.trim()) {
      showToast('error', 'Vui lòng nhập biển số xe');
      return;
    }
    if (!brand.trim()) {
      showToast('error', 'Vui lòng chọn hãng xe');
      return;
    }
    if (!model.trim()) {
      showToast('error', 'Vui lòng chọn dòng xe (Model)');
      return;
    }
    if (isUploadingImage) {
      showToast('warning', 'Ảnh đang được tải lên Cloudinary, vui lòng chờ hoàn tất.');
      return;
    }
    if (selectedFile && uploadError && !imageUrl) {
      showToast('error', 'Ảnh tải lên Cloudinary thất bại. Vui lòng thử tải lại hoặc xóa ảnh trước khi lưu.');
      return;
    }

    const data: CreateVehicleData | UpdateVehicleData = isCreate
      ? {
          licensePlate: formatPlate(licensePlate),
          brand: brand.trim(),
          model: model.trim(),
          vehicleType,
          seatCapacity,
          manufactureYear,
          initialOdometer,
          imageUrl: imageUrl.trim() || undefined,
        }
      : {
          brand: brand.trim(),
          model: model.trim(),
          vehicleType,
          seatCapacity,
          manufactureYear,
          currentOdometer,
          lastMaintenanceOdometer,
          imageUrl: imageUrl.trim() || undefined,
        };

    setIsSubmitting(true);
    try {
      await onSubmit(data, selectedDriverId, status);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isCreate ? 'Thêm phương tiện mới vào đội xe' : `Chỉnh sửa thông tin xe: ${vehicle?.licensePlate ?? ''}`}
      maxWidth="800px"
    >
      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
        {/* KHỐI 1: THÔNG TIN CHI TIẾT CỦA XE */}
        <div
          style={{
            background: 'rgba(255, 255, 255, 0.02)',
            border: '1px solid var(--border-color)',
            borderRadius: '12px',
            padding: '1.25rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '1rem', color: 'var(--accent-cyan)' }}>
            <Car size={18} />
            <h4 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 700, color: 'var(--text-main)' }}>
              Thông số chi tiết phương tiện
            </h4>
          </div>

          <div className="form-grid-2">
            {isCreate ? (
              <div className="form-group">
                <label className="form-label">
                  Biển số xe <span style={{ color: 'var(--accent-rose)' }}>*</span>
                </label>
                <input
                  type="text"
                  placeholder="VD: 29A-888.88"
                  value={licensePlate}
                  onChange={(e) => setLicensePlate(formatPlate(e.target.value))}
                  className="form-input mono"
                  style={{ fontWeight: 700, fontSize: '1rem', color: 'var(--accent-cyan)' }}
                  required
                />
              </div>
            ) : (
              <div className="form-group">
                <label className="form-label">Biển số xe (Cố định)</label>
                <input
                  type="text"
                  value={vehicle?.licensePlate || ''}
                  className="form-input mono"
                  style={{ fontWeight: 700, opacity: 0.8 }}
                  disabled
                />
              </div>
            )}

            <div className="form-group">
              <label htmlFor="vehicle-brand-select" className="form-label">
                Hãng xe <span style={{ color: 'var(--accent-rose)' }}>*</span>
              </label>
              <select
                id="vehicle-brand-select"
                value={isAddingBrand ? ADD_NEW_BRAND_VALUE : brand}
                onChange={(e) => handleBrandChange(e.target.value)}
                className="form-select"
                required={!isAddingBrand}
              >
                <option value="">-- Chọn hãng xe --</option>
                {brandOptions.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
                <option value={ADD_NEW_BRAND_VALUE}>+ Thêm hãng xe mới...</option>
              </select>

              {isAddingBrand && (
                <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.5rem' }}>
                  <input
                    type="text"
                    placeholder="Nhập tên hãng xe mới (VD: Subaru, Skoda...)"
                    value={newBrandInput}
                    onChange={(e) => setNewBrandInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleConfirmAddBrand();
                      }
                    }}
                    className="form-input"
                    style={{ flex: 1, minHeight: '36px', padding: '0.4rem 0.75rem', fontSize: '0.825rem' }}
                    autoFocus
                  />
                  <button
                    type="button"
                    onClick={handleConfirmAddBrand}
                    className="btn btn-primary btn-sm"
                    style={{ flexShrink: 0 }}
                  >
                    <Plus size={14} /> Thêm
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsAddingBrand(false);
                      setNewBrandInput('');
                    }}
                    className="btn btn-secondary btn-sm"
                    style={{ flexShrink: 0 }}
                    title="Hủy"
                  >
                    <X size={14} />
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="form-grid-2" style={{ marginTop: '1rem' }}>
            <div className="form-group">
              <label htmlFor="vehicle-model-select" className="form-label">
                Dòng xe (Model) <span style={{ color: 'var(--accent-rose)' }}>*</span>
              </label>
              <select
                id="vehicle-model-select"
                value={isAddingModel ? ADD_NEW_MODEL_VALUE : model}
                onChange={(e) => handleModelChange(e.target.value)}
                className="form-select"
                disabled={!brand}
                required={!isAddingModel}
              >
                {!brand ? (
                  <option value="">Vui lòng chọn hãng xe trước</option>
                ) : (
                  <>
                    <option value="">-- Chọn dòng xe ({brand}) --</option>
                    {modelOptions.map((m) => (
                      <option key={m.name} value={m.name}>
                        {m.name}
                      </option>
                    ))}
                    <option value={ADD_NEW_MODEL_VALUE}>+ Thêm dòng xe mới...</option>
                  </>
                )}
              </select>

              {brand && isAddingModel && (
                <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.5rem' }}>
                  <input
                    type="text"
                    placeholder={`Nhập dòng xe mới của ${brand}...`}
                    value={newModelInput}
                    onChange={(e) => setNewModelInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleConfirmAddModel();
                      }
                    }}
                    className="form-input"
                    style={{ flex: 1, minHeight: '36px', padding: '0.4rem 0.75rem', fontSize: '0.825rem' }}
                    autoFocus
                  />
                  <button
                    type="button"
                    onClick={handleConfirmAddModel}
                    className="btn btn-primary btn-sm"
                    style={{ flexShrink: 0 }}
                  >
                    <Plus size={14} /> Thêm
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsAddingModel(false);
                      setNewModelInput('');
                    }}
                    className="btn btn-secondary btn-sm"
                    style={{ flexShrink: 0 }}
                    title="Hủy"
                  >
                    <X size={14} />
                  </button>
                </div>
              )}
            </div>

            <div className="form-group">
              <label className="form-label">Phân loại xe</label>
              <select
                value={vehicleType}
                onChange={(e) => handleTypeChange(e.target.value as VehicleType)}
                className="form-select"
              >
                {(Object.keys(VEHICLE_TYPE_LABELS) as VehicleType[]).map((type) => (
                  <option key={type} value={type}>
                    {VEHICLE_TYPE_LABELS[type].long}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="form-grid-3" style={{ marginTop: '1rem' }}>
            <div className="form-group">
              <label className="form-label">Số chỗ ngồi</label>
              <input
                type="number"
                min="1"
                max="60"
                value={seatCapacity}
                onChange={(e) => setSeatCapacity(parseInt(e.target.value, 10) || 5)}
                className="form-input"
                required
              />
            </div>

            <div className="form-group">
              <label className="form-label">Năm sản xuất</label>
              <input
                type="number"
                min="1990"
                max={new Date().getFullYear()}
                value={manufactureYear}
                onChange={(e) => setManufactureYear(parseInt(e.target.value, 10) || new Date().getFullYear())}
                className="form-input"
                required
              />
            </div>

            {isCreate ? (
              <div className="form-group">
                <label className="form-label">Km ban đầu (Odometer)</label>
                <input
                  type="number"
                  min="0"
                  value={initialOdometer}
                  onChange={(e) => setInitialOdometer(parseInt(e.target.value, 10) || 0)}
                  className="form-input mono"
                  required
                />
              </div>
            ) : (
              <div className="form-group">
                <label className="form-label">Km hiện tại (Odometer)</label>
                <input
                  type="number"
                  min="0"
                  value={currentOdometer}
                  onChange={(e) => setCurrentOdometer(parseInt(e.target.value, 10) || 0)}
                  className="form-input mono"
                  required
                />
              </div>
            )}
          </div>

          {!isCreate && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', marginTop: '1rem' }}>
              <div className="form-group">
                <label className="form-label">Km bảo dưỡng gần nhất</label>
                <input
                  type="number"
                  min="0"
                  value={lastMaintenanceOdometer}
                  onChange={(e) => setLastMaintenanceOdometer(parseInt(e.target.value, 10) || 0)}
                  className="form-input mono"
                />
                <span style={{ fontSize: '0.75rem', color: 'var(--text-dim)', marginTop: '2px', display: 'block' }}>
                  Chu kỳ bảo dưỡng tiếp theo sẽ được tính sau mỗi {MAINTENANCE_INTERVAL_KM.toLocaleString('vi-VN')} km.
                </span>
              </div>
            </div>
          )}

          {/* Tải ảnh xe trực tiếp lên Cloudinary */}
          <div className="form-group" style={{ marginTop: '1rem', marginBottom: 0 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem' }}>
              <label className="form-label" style={{ margin: 0 }}>
                <ImageIcon size={14} color="var(--accent-cyan)" /> Ảnh phương tiện (Lưu trữ Cloudinary)
              </label>
              {imageUrl && !isUploadingImage && (
                <span
                  style={{
                    fontSize: '0.72rem',
                    fontWeight: 600,
                    color: 'var(--accent-emerald)',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px',
                  }}
                >
                  <CheckCircle2 size={13} /> Đã sẵn sàng lưu
                </span>
              )}
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleFileInputChange}
              style={{ display: 'none' }}
              aria-label="Chọn ảnh phương tiện từ thiết bị"
            />

            {!displayPreviewSrc ? (
              <div
                role="button"
                tabIndex={0}
                onClick={() => !isUploadingImage && fileInputRef.current?.click()}
                onKeyDown={(e) => {
                  if ((e.key === 'Enter' || e.key === ' ') && !isUploadingImage) {
                    e.preventDefault();
                    fileInputRef.current?.click();
                  }
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setIsDragOver(true);
                }}
                onDragLeave={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setIsDragOver(false);
                }}
                onDrop={handleDropFile}
                style={{
                  border: `1.5px dashed ${isDragOver ? 'var(--accent-cyan)' : uploadError ? 'var(--accent-rose)' : 'var(--border-input)'}`,
                  background: isDragOver ? 'rgba(6, 182, 212, 0.08)' : 'var(--bg-input)',
                  borderRadius: '12px',
                  padding: '1.25rem 1rem',
                  textAlign: 'center',
                  cursor: isUploadingImage ? 'not-allowed' : 'pointer',
                  transition: 'border-color 0.2s ease, background-color 0.2s ease',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: '0.5rem',
                }}
              >
                <div
                  style={{
                    width: '42px',
                    height: '42px',
                    borderRadius: '12px',
                    background: 'rgba(6, 182, 212, 0.14)',
                    color: 'var(--accent-cyan)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <UploadCloud size={22} />
                </div>
                <div style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--text-main)' }}>
                  Kéo thả ảnh vào đây hoặc <span style={{ color: 'var(--accent-cyan)', textDecoration: 'underline' }}>bấm để chọn từ thiết bị</span>
                </div>
                <div style={{ fontSize: '0.75rem', color: 'var(--text-dim)' }}>
                  Hỗ trợ JPG, PNG, WEBP, GIF • Dung lượng tối đa 5 MB • Tự động lưu lên Cloudinary
                </div>
              </div>
            ) : (
              <div
                style={{
                  border: `1px solid ${uploadError ? 'rgba(244, 63, 94, 0.45)' : 'var(--border-color)'}`,
                  background: 'var(--bg-input)',
                  borderRadius: '12px',
                  padding: '0.875rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '1rem',
                  flexWrap: 'wrap',
                }}
              >
                <div
                  style={{
                    width: '96px',
                    height: '68px',
                    borderRadius: '10px',
                    overflow: 'hidden',
                    border: '1px solid var(--border-color)',
                    background: 'rgba(0, 0, 0, 0.25)',
                    flexShrink: 0,
                    position: 'relative',
                  }}
                >
                  <img
                    src={displayPreviewSrc}
                    alt="Xem trước ảnh xe"
                    style={{
                      width: '100%',
                      height: '100%',
                      objectFit: 'cover',
                      opacity: isUploadingImage ? 0.55 : 1,
                    }}
                  />
                  {isUploadingImage && (
                    <div
                      style={{
                        position: 'absolute',
                        inset: 0,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        background: 'rgba(15, 23, 42, 0.45)',
                      }}
                    >
                      <Loader2 size={20} className="spin" color="#ffffff" />
                    </div>
                  )}
                </div>

                <div style={{ flex: '1 1 200px', minWidth: 0 }}>
                  <div
                    style={{
                      fontSize: '0.84rem',
                      fontWeight: 600,
                      color: 'var(--text-main)',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                    title={selectedFile?.name || imageUrl}
                  >
                    {selectedFile ? selectedFile.name : 'Ảnh phương tiện hiện tại'}
                  </div>

                  {isUploadingImage ? (
                    <div style={{ marginTop: '0.45rem' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.75rem', color: 'var(--accent-cyan)', marginBottom: '4px' }}>
                        <span>Đang tải ảnh lên Cloudinary...</span>
                        <span className="mono" style={{ fontWeight: 700 }}>{uploadProgress}%</span>
                      </div>
                      <div
                        style={{
                          width: '100%',
                          height: '6px',
                          borderRadius: '999px',
                          background: 'rgba(255, 255, 255, 0.08)',
                          overflow: 'hidden',
                        }}
                      >
                        <div
                          style={{
                            width: `${uploadProgress}%`,
                            height: '100%',
                            background: 'var(--gradient-brand)',
                            transition: 'width 0.15s ease',
                          }}
                        />
                      </div>
                    </div>
                  ) : uploadError ? (
                    <div style={{ fontSize: '0.75rem', color: '#fb7185', marginTop: '4px' }}>
                      Tải lên thất bại — bạn có thể bấm Thử lại hoặc chọn ảnh khác.
                    </div>
                  ) : (
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '3px' }}>
                      {selectedFile
                        ? `${(selectedFile.size / 1024).toFixed(0)} KB • Đã lưu trên Cloudinary`
                        : 'Ảnh đã lưu gắn với phương tiện này'}
                    </div>
                  )}
                </div>

                <div style={{ display: 'flex', gap: '0.5rem', flexShrink: 0 }}>
                  {uploadError && selectedFile && !isUploadingImage && (
                    <button
                      type="button"
                      onClick={() => void runCloudinaryUpload(selectedFile)}
                      className="btn btn-primary btn-sm"
                    >
                      <RefreshCw size={13} /> Thử lại
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={isUploadingImage}
                    className="btn btn-secondary btn-sm"
                  >
                    <UploadCloud size={13} /> Đổi ảnh
                  </button>
                  <button
                    type="button"
                    onClick={handleClearImage}
                    disabled={isUploadingImage}
                    className="btn btn-danger btn-sm"
                    title="Xóa ảnh"
                  >
                    <X size={13} /> Xóa
                  </button>
                </div>
              </div>
            )}

            {uploadError && (
              <div className="form-error-msg" style={{ marginTop: '0.45rem' }}>
                <AlertCircle size={14} style={{ flexShrink: 0 }} />
                <span>{uploadError}</span>
              </div>
            )}

            {!cloudinaryReady && !uploadError && (
              <div
                style={{
                  marginTop: '0.45rem',
                  fontSize: '0.75rem',
                  color: 'var(--accent-amber)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                }}
              >
                <AlertTriangle size={13} style={{ flexShrink: 0 }} />
                <span>
                  Chưa cấu hình biến <code>VITE_CLOUDINARY_CLOUD_NAME</code> &amp; <code>VITE_CLOUDINARY_UPLOAD_PRESET</code> trong <code>frontend/.env</code>.
                </span>
              </div>
            )}
          </div>
        </div>

        {/* KHỐI 2: TÌNH TRẠNG XE & TRẠNG THÁI VẬN HÀNH */}
        <div
          style={{
            background: 'rgba(255, 255, 255, 0.02)',
            border: '1px solid var(--border-color)',
            borderRadius: '12px',
            padding: '1.25rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: 'var(--accent-amber)' }}>
              <ShieldAlert size={18} />
              <h4 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 700, color: 'var(--text-main)' }}>
                Tình trạng xe & Trạng thái vận hành
              </h4>
            </div>
            <span style={{ fontSize: '0.75rem', color: 'var(--text-dim)' }}>
              {isCreate ? 'Thiết lập tình trạng ban đầu' : 'Cập nhật tình trạng hiện tại'}
            </span>
          </div>

          <div className="form-group">
            <label className="form-label">
              Tình trạng vận hành xe <span style={{ color: 'var(--accent-rose)' }}>*</span>
            </label>
            <div className="form-grid-2">
              {STATUS_OPTIONS.map((opt) => {
                const isSelected = status === opt.value;
                return (
                  <div
                    key={opt.value}
                    onClick={() => setStatus(opt.value)}
                    style={{
                      border: isSelected ? `2px solid ${opt.color}` : '1px solid var(--border-color)',
                      background: isSelected ? 'rgba(255, 255, 255, 0.06)' : 'rgba(255, 255, 255, 0.02)',
                      borderRadius: '10px',
                      padding: '0.75rem',
                      cursor: 'pointer',
                      transition: 'all 0.2s ease',
                      position: 'relative',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '4px' }}>
                      <span style={{ fontWeight: 700, fontSize: '0.85rem', color: isSelected ? opt.color : 'var(--text-main)' }}>
                        {opt.label}
                      </span>
                      <input
                        type="radio"
                        name="vehicle-status"
                        checked={isSelected}
                        onChange={() => setStatus(opt.value)}
                        style={{ accentColor: opt.color }}
                      />
                    </div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', lineHeight: '1.3' }}>
                      {opt.desc}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Đánh giá tình trạng kỹ thuật & định mức bảo dưỡng */}
          <div
            style={{
              marginTop: '1rem',
              padding: '0.75rem 1rem',
              borderRadius: '8px',
              background: isMaintenanceOverdue ? 'rgba(239, 68, 68, 0.1)' : 'rgba(16, 185, 129, 0.08)',
              border: isMaintenanceOverdue ? '1px solid rgba(239, 68, 68, 0.35)' : '1px solid rgba(16, 185, 129, 0.25)',
              display: 'flex',
              alignItems: 'center',
              gap: '0.75rem',
            }}
          >
            {isMaintenanceOverdue ? (
              <>
                <AlertTriangle size={18} color="#ef4444" style={{ flexShrink: 0 }} />
                <div>
                  <div style={{ fontWeight: 700, color: '#f87171', fontSize: '0.85rem' }}>
                    Tình trạng kỹ thuật: QUÁ HẠN BẢO DƯỠNG ĐỊNH KỲ
                  </div>
                  <div style={{ color: 'var(--text-muted)', fontSize: '0.75rem', marginTop: '2px' }}>
                    Xe đã vận hành <strong>{kmSinceMaintenance.toLocaleString('vi-VN')} km</strong> kể từ lần bảo dưỡng gần nhất (đã đến định mức {MAINTENANCE_INTERVAL_KM.toLocaleString('vi-VN')} km). Hệ thống sẽ kích hoạt tính năng gửi mail thông báo cho chủ xe.
                  </div>
                </div>
              </>
            ) : (
              <>
                <CheckCircle2 size={18} color="#10b981" style={{ flexShrink: 0 }} />
                <div>
                  <div style={{ fontWeight: 700, color: '#34d399', fontSize: '0.85rem' }}>
                    Tình trạng kỹ thuật: AN TOÀN / ĐẠT CHUẨN KIỂM ĐỊNH
                  </div>
                  <div style={{ color: 'var(--text-muted)', fontSize: '0.75rem', marginTop: '2px' }}>
                    Xe đã đi {kmSinceMaintenance.toLocaleString('vi-VN')} km. Còn lại {Math.max(0, MAINTENANCE_INTERVAL_KM - kmSinceMaintenance).toLocaleString('vi-VN')} km nữa tới kỳ bảo dưỡng định kỳ tiếp theo.
                  </div>
                </div>
              </>
            )}
          </div>
        </div>

        {/* KHỐI 3: THÔNG TIN CHI TIẾT TÀI XẾ PHỤ TRÁCH */}
        <div
          style={{
            background: 'rgba(255, 255, 255, 0.02)',
            border: '1px solid var(--border-color)',
            borderRadius: '12px',
            padding: '1.25rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: 'var(--accent-emerald)' }}>
              <UserIcon size={18} />
              <h4 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 700, color: 'var(--text-main)' }}>
                Thông tin phân công tài xế phụ trách
              </h4>
            </div>
            <span style={{ fontSize: '0.75rem', color: 'var(--text-dim)' }}>
              {isCreate ? 'Tùy chọn gán tài xế ngay' : 'Có thể thay đổi hoặc thu hồi'}
            </span>
          </div>

          <div className="form-group">
            <label className="form-label">Chọn tài xế phụ trách</label>
            <select
              value={selectedDriverId || ''}
              onChange={(e) => setSelectedDriverId(e.target.value ? parseInt(e.target.value, 10) : null)}
              className="form-select"
            >
              <option value="">-- Chưa phân công (Để trống phương tiện) --</option>
              {drivers.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.fullName} {d.driverLicenseClass ? `[Bằng ${d.driverLicenseClass}]` : ''} - {d.phone || d.email}
                </option>
              ))}
            </select>
          </div>

          {/* DRIVER PREVIEW CARD THỜI GIAN THỰC */}
          {selectedDriver ? (
            <div
              style={{
                marginTop: '1rem',
                background: 'rgba(16, 185, 129, 0.06)',
                border: '1px solid rgba(16, 185, 129, 0.25)',
                borderRadius: '10px',
                padding: '1rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.75rem',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                  <div
                    style={{
                      width: '38px',
                      height: '38px',
                      borderRadius: '50%',
                      background: 'linear-gradient(135deg, #10b981 0%, #06b6d4 100%)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontWeight: 700,
                      color: '#fff',
                      fontSize: '0.9rem',
                    }}
                  >
                    {selectedDriver.fullName.charAt(0).toUpperCase()}
                  </div>
                  <div>
                    <div style={{ fontWeight: 700, color: 'var(--text-main)', fontSize: '0.95rem' }}>
                      {selectedDriver.fullName}
                    </div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                      Tài xế chuyên nghiệp hệ thống VMS
                    </div>
                  </div>
                </div>

                {selectedDriver.driverLicenseClass && (
                  <span
                    className="badge badge-neutral"
                    style={{
                      background: 'rgba(16, 185, 129, 0.15)',
                      color: '#34d399',
                      border: '1px solid rgba(16, 185, 129, 0.4)',
                      fontWeight: 700,
                      padding: '3px 8px',
                    }}
                  >
                    Bằng lái hạng {selectedDriver.driverLicenseClass}
                  </span>
                )}
              </div>

              <div
                className="form-grid-3"
                style={{
                  fontSize: '0.8125rem',
                  borderTop: '1px dashed rgba(16, 185, 129, 0.2)',
                  paddingTop: '0.75rem',
                }}
              >
                <div>
                  <div style={{ color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '4px', fontSize: '0.75rem' }}>
                    <Phone size={12} style={{ color: 'var(--accent-emerald)' }} /> Điện thoại:
                  </div>
                  <div style={{ fontWeight: 600, color: 'var(--text-main)', marginTop: '2px' }}>
                    {selectedDriver.phone || 'Chưa cập nhật'}
                  </div>
                </div>

                <div>
                  <div style={{ color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '4px', fontSize: '0.75rem' }}>
                    <Mail size={12} style={{ color: 'var(--accent-blue)' }} /> Email:
                  </div>
                  <div style={{ fontWeight: 600, color: 'var(--text-main)', marginTop: '2px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {selectedDriver.email}
                  </div>
                </div>

                <div>
                  <div style={{ color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '4px', fontSize: '0.75rem' }}>
                    <FileText size={12} /> Số GPLX:
                  </div>
                  <div className="mono" style={{ fontWeight: 600, color: 'var(--text-main)', marginTop: '2px' }}>
                    {selectedDriver.driverLicenseNumber || 'Đang cập nhật'}
                  </div>
                </div>
              </div>

              {/* Cảnh báo hạng bằng lái nếu có */}
              {licenseWarning && (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    color: 'var(--accent-amber)',
                    fontSize: '0.75rem',
                    background: 'rgba(245, 158, 11, 0.1)',
                    padding: '6px 10px',
                    borderRadius: '6px',
                    border: '1px solid rgba(245, 158, 11, 0.25)',
                  }}
                >
                  <AlertCircle size={14} style={{ flexShrink: 0 }} />
                  <span>{licenseWarning}</span>
                </div>
              )}
            </div>
          ) : (
            <div style={{ fontSize: '0.75rem', color: 'var(--text-dim)', marginTop: '0.5rem', fontStyle: 'italic' }}>
              Xe sẽ ở trạng thái chưa phân công và có thể bàn giao cho tài xế bất kỳ lúc nào sau này.
            </div>
          )}
        </div>

        {/* NÚT THAO TÁC */}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '0.5rem' }}>
          <button type="button" onClick={onClose} className="btn btn-secondary" disabled={isSubmitting}>
            Hủy bỏ
          </button>
          <button type="submit" className="btn btn-primary" disabled={isSubmitting || isUploadingImage}>
            {isUploadingImage
              ? `Đang tải ảnh lên (${uploadProgress}%)...`
              : isSubmitting
                ? isCreate ? 'Đang thêm phương tiện...' : 'Đang cập nhật...'
                : isCreate ? 'Thêm phương tiện vào đội xe' : 'Lưu thay đổi'}
          </button>
        </div>
      </form>
    </Modal>
  );
};

export default VehicleFormModal;
