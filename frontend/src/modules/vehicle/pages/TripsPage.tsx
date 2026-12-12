import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { vehicleService } from '../services/vehicleService';
import { userService } from '../../user/services/userService';
import { Vehicle, VehicleTrip, TripStatus, User } from '../../../types';
import { useAuth } from '../../../context/AuthContext';
import { useToast } from '../../../context/ToastContext';
import { TableSkeleton, Skeleton } from '../../../components/common/Skeleton';
import { EmptyState } from '../../../components/common/EmptyState';
import { Pagination, usePagination } from '../../../components/common/Pagination';
import { ReturnVehicleModal } from '../components/ReturnVehicleModal';
import { AssignDriverModal } from '../components/AssignDriverModal';
import { DriversStatus } from '../hooks/useVehicleActions';
import {
  CalendarClock,
  Navigation,
  CheckCircle2,
  XCircle,
  Search,
  RotateCcw,
  Car,
  Gauge,
  Clock,
  ArrowRight,
  UserCheck,
  Calendar,
} from 'lucide-react';

interface EnrichedTrip extends VehicleTrip {
  brandModel: string;
}

type CellKind = 'AVAILABLE' | 'IN_PROGRESS' | 'COMPLETED' | 'MAINTENANCE' | 'DECOMMISSIONED';

interface CellInfo {
  kind: CellKind;
  symbol: string;
  label: string;
  trip?: EnrichedTrip;
}

const formatIsoDate = (d: Date): string => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

const formatDateTime = (iso?: string): string => {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString('vi-VN', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
};

const formatDuration = (minutes?: number): string => {
  if (minutes === undefined || minutes === null) return '—';
  if (minutes < 60) return `${minutes} phút`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m > 0 ? `${h} giờ ${m} phút` : `${h} giờ`;
};

const getMonthRange = (year: number, monthIndex: number): { from: string; to: string } => {
  const start = new Date(year, monthIndex, 1);
  const end = new Date(year, monthIndex + 1, 0);
  return { from: formatIsoDate(start), to: formatIsoDate(end) };
};

export const TripsPage: React.FC = () => {
  const { user } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const isDriver = user?.role === 'DRIVER';

  const now = new Date();
  const initialRange = getMonthRange(now.getFullYear(), now.getMonth());
  const todayIso = formatIsoDate(now);

  // Schedule matrix range state
  const [fromDate, setFromDate] = useState<string>(initialRange.from);
  const [toDate, setToDate] = useState<string>(initialRange.to);
  const [hoveredCell, setHoveredCell] = useState<{
    plate: string;
    dayLabel: string;
    info: CellInfo;
  } | null>(null);

  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [trips, setTrips] = useState<EnrichedTrip[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<TripStatus | 'ALL'>('ALL');
  const [vehicleFilter, setVehicleFilter] = useState<number | 'ALL'>('ALL');

  const [returningVehicle, setReturningVehicle] = useState<Vehicle | null>(null);
  const [assigningVehicle, setAssigningVehicle] = useState<Vehicle | null>(null);
  const [drivers, setDrivers] = useState<User[]>([]);
  const [driversStatus, setDriversStatus] = useState<DriversStatus>('idle');

  const loadDrivers = useCallback(async () => {
    setDriversStatus('loading');
    try {
      const list = await userService.getUsers('DRIVER');
      setDrivers(list);
      setDriversStatus('ready');
    } catch {
      try {
        const list = await userService.getAvailableDrivers();
        setDrivers(list);
        setDriversStatus('ready');
      } catch {
        setDrivers([]);
        setDriversStatus('error');
      }
    }
  }, []);

  const fetchTripsData = useCallback(async () => {
    setIsLoading(true);
    try {
      const vehicleList = await vehicleService.getVehicles(
        undefined,
        undefined,
        undefined,
        isDriver && user ? user.id : undefined
      );
      setVehicles(vehicleList);

      const tripResults = await Promise.allSettled(
        vehicleList.map((v) =>
          vehicleService.getTrips(v.id).then((list) =>
            list.map((t) => ({
              ...t,
              brandModel: `${v.brand} ${v.model}`,
            }))
          )
        )
      );

      const merged: EnrichedTrip[] = [];
      tripResults.forEach((res) => {
        if (res.status === 'fulfilled') {
          merged.push(...res.value);
        }
      });

      merged.sort((a, b) => (b.startedAt || '').localeCompare(a.startedAt || '') || b.id - a.id);
      setTrips(merged);
    } catch {
      showToast('error', 'Không thể tải dữ liệu lịch xe & chuyến đi');
    } finally {
      setIsLoading(false);
    }
  }, [isDriver, user, showToast]);

  useEffect(() => {
    void fetchTripsData();
  }, [fetchTripsData]);

  const handleShiftMonth = (offset: number | 'current') => {
    if (offset === 'current') {
      const cur = new Date();
      const range = getMonthRange(cur.getFullYear(), cur.getMonth());
      setFromDate(range.from);
      setToDate(range.to);
      return;
    }
    const base = new Date((fromDate || todayIso) + 'T00:00:00');
    const range = getMonthRange(base.getFullYear(), base.getMonth() + offset);
    setFromDate(range.from);
    setToDate(range.to);
  };

  // Build day columns for the selected date range (capped at 62 days for UI safety)
  const scheduleDays = useMemo(() => {
    if (!fromDate || !toDate) return [];
    const start = new Date(fromDate + 'T00:00:00');
    const end = new Date(toDate + 'T00:00:00');
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || start > end) return [];

    const days: { iso: string; label: string; isToday: boolean }[] = [];
    const cursor = new Date(start);
    let safety = 0;
    while (cursor <= end && safety < 62) {
      const iso = formatIsoDate(cursor);
      days.push({
        iso,
        label: `${cursor.getDate()}/${cursor.getMonth() + 1}`,
        isToday: iso === todayIso,
      });
      cursor.setDate(cursor.getDate() + 1);
      safety += 1;
    }
    return days;
  }, [fromDate, toDate, todayIso]);

  // Group trips by vehicleId for fast O(1) lookup in matrix
  const tripsByVehicle = useMemo(() => {
    const map: Record<number, EnrichedTrip[]> = {};
    trips.forEach((t) => {
      if (!map[t.vehicleId]) map[t.vehicleId] = [];
      map[t.vehicleId].push(t);
    });
    return map;
  }, [trips]);

  const getCellInfo = useCallback(
    (vehicle: Vehicle, dayIso: string): CellInfo => {
      if (vehicle.status === 'DECOMMISSIONED') {
        return { kind: 'DECOMMISSIONED', symbol: 'X', label: 'Ngừng khai thác' };
      }

      const periods = vehicle.maintenancePeriods ?? [];
      const servicedOnDay = periods.some(({ startedOn, completedOn }) =>
        startedOn <= dayIso && (completedOn ? dayIso < completedOn : dayIso <= todayIso)
      );
      if (servicedOnDay || (dayIso === todayIso && vehicle.status === 'MAINTENANCE')) {
        return { kind: 'MAINTENANCE', symbol: 'BD', label: 'Bảo dưỡng' };
      }
      if (dayIso === todayIso && vehicle.status === 'MAINTENANCE_DUE') {
        return { kind: 'MAINTENANCE', symbol: 'BD', label: 'Đến hạn bảo dưỡng' };
      }
      if (dayIso === todayIso && vehicle.status === 'AVAILABLE' &&
          periods.some(({ completedOn }) => completedOn === todayIso)) {
        return { kind: 'AVAILABLE', symbol: '·', label: 'Xe trống / Sẵn sàng' };
      }

      const vehicleTrips = tripsByVehicle[vehicle.id] || [];
      const activeMatch = vehicleTrips.find((t) => {
        if (t.status !== 'IN_PROGRESS') return false;
        const startIso = (t.startedAt || '').slice(0, 10);
        const upperIso = todayIso > startIso ? todayIso : startIso;
        return dayIso >= startIso && dayIso <= upperIso;
      });

      if (activeMatch) {
        return {
          kind: 'IN_PROGRESS',
          symbol: '●',
          label: `Đang chạy${activeMatch.driverName ? ` (${activeMatch.driverName})` : ''}`,
          trip: activeMatch,
        };
      }

      const completedMatch = vehicleTrips.find((t) => {
        if (t.status !== 'COMPLETED') return false;
        const startIso = (t.startedAt || '').slice(0, 10);
        const endIso = (t.endedAt || t.startedAt || '').slice(0, 10);
        return dayIso >= startIso && dayIso <= endIso;
      });

      if (completedMatch) {
        return {
          kind: 'COMPLETED',
          symbol: '✓',
          label: `Đã chạy${completedMatch.driverName ? ` (${completedMatch.driverName})` : ''}${
            completedMatch.distanceKm ? ` • +${completedMatch.distanceKm} km` : ''
          }`,
          trip: completedMatch,
        };
      }

      if (vehicle.status === 'IN_USE' && dayIso === todayIso) {
        return {
          kind: 'IN_PROGRESS',
          symbol: '●',
          label: `Đang chạy${vehicle.assignedDriverName ? ` (${vehicle.assignedDriverName})` : ''}`,
        };
      }

      return { kind: 'AVAILABLE', symbol: '·', label: 'Xe trống / Sẵn sàng' };
    },
    [tripsByVehicle, todayIso]
  );

  const handleCellClick = (vehicle: Vehicle, info: CellInfo) => {
    if (info.kind === 'IN_PROGRESS') {
      setReturningVehicle(vehicle);
      return;
    }
    if (info.kind === 'COMPLETED') {
      setVehicleFilter(vehicle.id);
      return;
    }
    if (info.kind === 'AVAILABLE' && !isDriver && vehicle.status === 'AVAILABLE') {
      setAssigningVehicle(vehicle);
      void loadDrivers();
      return;
    }
    if (info.kind === 'MAINTENANCE' && !isDriver) {
      navigate('/maintenance');
    }
  };

  const handleAssignSubmit = async (driverId: number, driverName: string, driverEmail?: string) => {
    if (!assigningVehicle) return;
    try {
      await vehicleService.assignDriver(assigningVehicle.id, driverId, driverName, driverEmail);
      showToast('success', `Đã bàn giao xe ${assigningVehicle.licensePlate} cho tài xế ${driverName}!`);
      setAssigningVehicle(null);
      window.dispatchEvent(new CustomEvent('vms-notification-refresh'));
      void fetchTripsData();
    } catch {
      showToast('error', 'Không thể bàn giao xe');
    }
  };

  const handleReturnSubmit = async (newOdometer: number, notes: string) => {
    if (!returningVehicle) return;
    try {
      const updated = await vehicleService.returnVehicle(returningVehicle.id, newOdometer, notes);
      if (updated.status === 'MAINTENANCE_DUE') {
        showToast('warning', `Xe ${updated.licensePlate} đã đến hạn bảo dưỡng và đang chờ Manager/Admin đưa vào xưởng.`);
      } else {
        showToast('success', `Đã trả xe ${updated.licensePlate} và hoàn tất chuyến đi.`);
      }
      setReturningVehicle(null);
      window.dispatchEvent(new CustomEvent('vms-notification-refresh'));
      void fetchTripsData();
    } catch {
      showToast('error', 'Không thể hoàn tất trả xe');
    }
  };

  const activeVehicles = useMemo(
    () => vehicles.filter((v) => v.status === 'IN_USE'),
    [vehicles]
  );

  const stats = useMemo(() => {
    const inProgress = trips.filter((t) => t.status === 'IN_PROGRESS').length;
    const completed = trips.filter((t) => t.status === 'COMPLETED').length;
    const totalDistance = trips.reduce((acc, t) => acc + (t.distanceKm || 0), 0);
    const availableCount = vehicles.filter((v) => v.status === 'AVAILABLE').length;
    return { inProgress, completed, totalDistance, availableCount };
  }, [trips, vehicles]);

  const filteredTrips = useMemo(() => {
    const q = search.trim().toLowerCase();
    return trips.filter((t) => {
      const matchStatus = statusFilter === 'ALL' || t.status === statusFilter;
      const matchVehicle = vehicleFilter === 'ALL' || t.vehicleId === vehicleFilter;
      const matchSearch =
        !q ||
        t.vehiclePlate.toLowerCase().includes(q) ||
        t.brandModel.toLowerCase().includes(q) ||
        (t.driverName || '').toLowerCase().includes(q) ||
        (t.notes || '').toLowerCase().includes(q);
      return matchStatus && matchVehicle && matchSearch;
    });
  }, [trips, statusFilter, vehicleFilter, search]);

  const schedulePagination = usePagination(vehicles, 10);
  const tripPagination = usePagination(filteredTrips, 10);

  useEffect(() => {
    tripPagination.setCurrentPage(1);
  }, [search, statusFilter, vehicleFilter]);

  const getTripStatusBadge = (status: TripStatus) => {
    switch (status) {
      case 'IN_PROGRESS':
        return (
          <span className="badge badge-info">
            <span className="pulse-dot" /> Đang thực hiện
          </span>
        );
      case 'COMPLETED':
        return (
          <span className="badge badge-success">
            <CheckCircle2 size={12} /> Hoàn thành
          </span>
        );
      case 'CANCELLED':
        return (
          <span className="badge badge-danger">
            <XCircle size={12} /> Đã hủy
          </span>
        );
    }
  };

  const getCellClassName = (kind: CellKind) => {
    switch (kind) {
      case 'IN_PROGRESS':
        return 'schedule-cell schedule-cell-in-progress';
      case 'COMPLETED':
        return 'schedule-cell schedule-cell-completed';
      case 'MAINTENANCE':
        return 'schedule-cell schedule-cell-maintenance';
      case 'DECOMMISSIONED':
        return 'schedule-cell schedule-cell-decommissioned';
      case 'AVAILABLE':
      default:
        return 'schedule-cell schedule-cell-available';
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.35rem' }}>
      {/* KPI Cards */}
      <div className="responsive-kpi-grid">
        <div className="kpi-accent-card" style={{ '--kpi-accent': '#3b82f6' } as React.CSSProperties}>
          <div className="kpi-accent-icon" style={{ background: 'rgba(59, 130, 246, 0.14)', color: 'var(--accent-blue)' }}>
            <Navigation size={22} />
          </div>
          <div>
            <div style={{ fontSize: '1.5rem', fontWeight: 800, color: 'var(--text-main)' }}>
              {isLoading ? <Skeleton width="40px" height="28px" /> : stats.inProgress}
            </div>
            <div style={{ fontSize: '0.8125rem', fontWeight: 600, color: 'var(--text-muted)' }}>Chuyến đang chạy</div>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-dim)' }}>Theo dõi hành trình trực tiếp</div>
          </div>
        </div>

        <div className="kpi-accent-card" style={{ '--kpi-accent': '#10b981' } as React.CSSProperties}>
          <div className="kpi-accent-icon" style={{ background: 'rgba(16, 185, 129, 0.14)', color: 'var(--accent-emerald)' }}>
            <CheckCircle2 size={22} />
          </div>
          <div>
            <div style={{ fontSize: '1.5rem', fontWeight: 800, color: 'var(--text-main)' }}>
              {isLoading ? <Skeleton width="40px" height="28px" /> : stats.completed}
            </div>
            <div style={{ fontSize: '0.8125rem', fontWeight: 600, color: 'var(--text-muted)' }}>Chuyến đã hoàn thành</div>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-dim)' }}>Tổng {trips.length} lượt điều phối</div>
          </div>
        </div>

        <div className="kpi-accent-card" style={{ '--kpi-accent': '#8b5cf6' } as React.CSSProperties}>
          <div className="kpi-accent-icon" style={{ background: 'rgba(139, 92, 246, 0.14)', color: 'var(--accent-purple)' }}>
            <Gauge size={22} />
          </div>
          <div>
            <div className="mono" style={{ fontSize: '1.4rem', fontWeight: 800, color: 'var(--text-main)' }}>
              {isLoading ? <Skeleton width="80px" height="28px" /> : `${stats.totalDistance.toLocaleString('vi-VN')} km`}
            </div>
            <div style={{ fontSize: '0.8125rem', fontWeight: 600, color: 'var(--text-muted)' }}>Tổng quãng đường</div>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-dim)' }}>Tích lũy từ các chuyến đi</div>
          </div>
        </div>

        <div
          className="kpi-accent-card"
          style={{ '--kpi-accent': '#06b6d4', cursor: 'pointer' } as React.CSSProperties}
          onClick={() => navigate('/vehicles?status=AVAILABLE')}
        >
          <div className="kpi-accent-icon" style={{ background: 'rgba(6, 182, 212, 0.14)', color: 'var(--accent-cyan)' }}>
            <Car size={22} />
          </div>
          <div>
            <div style={{ fontSize: '1.5rem', fontWeight: 800, color: 'var(--text-main)' }}>
              {isLoading ? <Skeleton width="40px" height="28px" /> : stats.availableCount}
            </div>
            <div style={{ fontSize: '0.8125rem', fontWeight: 600, color: 'var(--text-muted)' }}>Xe sẵn sàng điều phối</div>
            <div style={{ fontSize: '0.75rem', color: 'var(--accent-blue)', fontWeight: 600 }}>Bấm để giao xe &rarr;</div>
          </div>
        </div>
      </div>

      {/* Daily Vehicle Schedule Matrix (Lịch xe theo ngày) */}
      <div className="glass-panel" style={{ padding: '1.35rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        {/* Date Range Toolbar */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.875rem', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.625rem', flexWrap: 'wrap' }}>
            <span style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-dim)', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
              <Calendar size={14} color="var(--accent-blue)" /> TỪ
            </span>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="form-input"
              style={{ width: 'auto', minHeight: '36px', padding: '0.25rem 0.65rem', fontSize: '0.8125rem' }}
            />

            <span style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-dim)' }}>ĐẾN</span>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="form-input"
              style={{ width: 'auto', minHeight: '36px', padding: '0.25rem 0.65rem', fontSize: '0.8125rem' }}
            />

            <div className="period-pill-bar">
              <button type="button" onClick={() => handleShiftMonth('current')} className="period-pill">
                Tháng này
              </button>
              <button type="button" onClick={() => handleShiftMonth(-1)} className="period-pill">
                Tháng trước
              </button>
              <button type="button" onClick={() => handleShiftMonth(1)} className="period-pill">
                Tháng sau
              </button>
            </div>
          </div>

          <button type="button" onClick={fetchTripsData} className="btn btn-secondary btn-sm">
            <RotateCcw size={14} /> Làm mới
          </button>
        </div>

        {/* Color Legend & Hover Inspector */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap', fontSize: '0.8rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', fontWeight: 600, color: 'var(--text-muted)' }}>
              <span style={{ width: '11px', height: '11px', borderRadius: '3px', background: '#10b981', display: 'inline-block' }} />
              Trống
            </span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', fontWeight: 600, color: 'var(--text-muted)' }}>
              <span style={{ width: '11px', height: '11px', borderRadius: '3px', background: '#3b82f6', display: 'inline-block' }} />
              Đang chạy
            </span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', fontWeight: 600, color: 'var(--text-muted)' }}>
              <span style={{ width: '11px', height: '11px', borderRadius: '3px', background: '#06b6d4', display: 'inline-block' }} />
              Đã hoàn thành
            </span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', fontWeight: 600, color: 'var(--text-muted)' }}>
              <span style={{ width: '11px', height: '11px', borderRadius: '3px', background: '#8b5cf6', display: 'inline-block' }} />
              Bảo dưỡng
            </span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', fontWeight: 600, color: 'var(--text-muted)' }}>
              <span style={{ width: '11px', height: '11px', borderRadius: '3px', background: '#64748b', display: 'inline-block' }} />
              Ngừng khai thác
            </span>
          </div>

          {hoveredCell ? (
            <span
              style={{
                padding: '0.25rem 0.65rem',
                borderRadius: '8px',
                background: 'rgba(59, 130, 246, 0.1)',
                border: '1px solid rgba(59, 130, 246, 0.3)',
                color: 'var(--accent-blue)',
                fontWeight: 600,
                fontSize: '0.75rem',
              }}
            >
              <span className="mono">{hoveredCell.plate}</span> • {hoveredCell.dayLabel}: {hoveredCell.info.label}
            </span>
          ) : (
            <span style={{ fontSize: '0.75rem', color: 'var(--text-dim)' }}>
              {isDriver
                ? 'Rê chuột vào ô ngày để xem chi tiết lịch trình'
                : 'Bấm vào ô Trống để bàn giao xe hoặc ô Đang chạy để trả xe'}
            </span>
          )}
        </div>

        {/* Matrix Grid */}
        {isLoading ? (
          <Skeleton height="220px" borderRadius="12px" />
        ) : vehicles.length === 0 ? (
          <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-dim)', fontSize: '0.875rem' }}>
            Chưa có phương tiện nào để hiển thị lịch xe.
          </div>
        ) : scheduleDays.length === 0 ? (
          <div style={{ padding: '1.5rem', textAlign: 'center', color: 'var(--accent-rose)', fontSize: '0.875rem' }}>
            Khoảng ngày không hợp lệ. Vui lòng chọn ngày bắt đầu nhỏ hơn hoặc bằng ngày kết thúc.
          </div>
        ) : (
          <>
          <div className="schedule-matrix-wrap">
            <table className="schedule-matrix-table">
              <thead>
                <tr>
                  <th className="schedule-sticky-col" style={{ textAlign: 'center', fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-muted)' }}>
                    XE
                  </th>
                  {scheduleDays.map((day) => (
                    <th
                      key={day.iso}
                      className={`schedule-day-header ${day.isToday ? 'is-today' : ''}`}
                      title={day.isToday ? 'Hôm nay' : day.iso}
                    >
                      {day.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {schedulePagination.paginatedItems.map((v) => (
                  <tr key={v.id}>
                    <td className="schedule-sticky-col">
                      <div className="mono" style={{ fontWeight: 800, fontSize: '0.85rem', color: 'var(--text-main)' }}>
                        {v.licensePlate}
                      </div>
                      <div style={{ fontSize: '0.72rem', color: 'var(--text-dim)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {v.brand} {v.model}
                      </div>
                    </td>
                    {scheduleDays.map((day) => {
                      const info = getCellInfo(v, day.iso);
                      return (
                        <td
                          key={`${v.id}-${day.iso}`}
                          className={getCellClassName(info.kind)}
                          title={`${v.licensePlate} (${day.label}): ${info.label}`}
                          onMouseEnter={() => setHoveredCell({ plate: v.licensePlate, dayLabel: day.label, info })}
                          onMouseLeave={() => setHoveredCell(null)}
                          onClick={() => handleCellClick(v, info)}
                        >
                          {info.symbol}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div style={{ marginTop: '0.5rem' }}>
            <Pagination
              currentPage={schedulePagination.currentPage}
              totalPages={schedulePagination.totalPages}
              totalItems={schedulePagination.totalItems}
              pageSize={schedulePagination.pageSize}
              onPageChange={schedulePagination.setCurrentPage}
              onPageSizeChange={schedulePagination.setPageSize}
              itemLabel="xe"
            />
          </div>
          </>
        )}
      </div>

      {/* Active Trips Spotlight */}
      {!isLoading && activeVehicles.length > 0 && (
        <div className="glass-panel" style={{ padding: '1.35rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.5rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Clock size={18} color="var(--accent-blue)" />
              <h3 style={{ fontSize: '1rem', fontWeight: 700, margin: 0 }}>
                Phương tiện đang lưu thông ({activeVehicles.length})
              </h3>
            </div>
            <button type="button" onClick={() => navigate('/vehicles')} className="btn btn-secondary btn-sm">
              Mở bảng điều phối <ArrowRight size={14} />
            </button>
          </div>

          <div className="responsive-card-grid">
            {activeVehicles.map((v) => (
              <div
                key={v.id}
                style={{
                  padding: '1rem',
                  borderRadius: '12px',
                  border: '1px solid rgba(59, 130, 246, 0.25)',
                  background: 'rgba(59, 130, 246, 0.05)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.75rem',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                  <div>
                    <div className="mono" style={{ fontSize: '1rem', fontWeight: 800, color: 'var(--accent-blue)' }}>
                      {v.licensePlate}
                    </div>
                    <div style={{ fontSize: '0.8125rem', fontWeight: 600, color: 'var(--text-main)' }}>
                      {v.brand} {v.model}
                    </div>
                  </div>
                  <span className="badge badge-info">Đang chạy</span>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8125rem', color: 'var(--text-muted)' }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                    <UserCheck size={14} color="var(--accent-cyan)" />
                    {v.assignedDriverName || 'Chưa rõ tài xế'}
                  </span>
                  <span className="mono" style={{ fontWeight: 600 }}>
                    {v.currentOdometer.toLocaleString('vi-VN')} km
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => setReturningVehicle(v)}
                  className="btn btn-primary btn-sm"
                  style={{ width: '100%' }}
                >
                  Kết thúc chuyến &amp; Trả xe
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Filter Bar */}
      <div
        className="glass-panel"
        style={{
          padding: '1rem 1.25rem',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.875rem',
          flexWrap: 'wrap',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flex: 1, minWidth: '240px', flexWrap: 'wrap' }}>
          <div style={{ position: 'relative', flex: 1, minWidth: '210px', maxWidth: '340px' }}>
            <Search size={16} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-dim)' }} />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm biển số, tài xế, ghi chú..."
              className="form-input"
              style={{ paddingLeft: '2.25rem', minHeight: '38px' }}
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as TripStatus | 'ALL')}
            className="form-select"
            style={{ width: 'auto', minHeight: '38px' }}
          >
            <option value="ALL">Tất cả trạng thái</option>
            <option value="IN_PROGRESS">Đang thực hiện</option>
            <option value="COMPLETED">Hoàn thành</option>
            <option value="CANCELLED">Đã hủy</option>
          </select>

          <select
            value={vehicleFilter}
            onChange={(e) => setVehicleFilter(e.target.value === 'ALL' ? 'ALL' : Number(e.target.value))}
            className="form-select"
            style={{ width: 'auto', minHeight: '38px' }}
          >
            <option value="ALL">Tất cả phương tiện</option>
            {vehicles.map((v) => (
              <option key={v.id} value={v.id}>
                {v.licensePlate} — {v.brand} {v.model}
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={() => {
            setSearch('');
            setStatusFilter('ALL');
            setVehicleFilter('ALL');
          }}
          className="btn btn-secondary btn-sm"
        >
          Xóa bộ lọc
        </button>
      </div>

      {/* Trips Table */}
      <div className="glass-panel" style={{ padding: '1.25rem' }}>
        {isLoading ? (
          <TableSkeleton rows={6} columns={7} />
        ) : filteredTrips.length === 0 ? (
          <EmptyState
            icon={<CalendarClock size={28} />}
            title="Chưa có dữ liệu chuyến đi"
            description="Không có lịch trình nào khớp với bộ lọc hiện tại hoặc chưa có lượt bàn giao xe nào."
            actionText="Đi tới Đội xe để bàn giao"
            onAction={() => navigate('/vehicles')}
          />
        ) : (
          <>
          <div className="data-table-container">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Biển số &amp; Xe</th>
                  <th>Tài xế</th>
                  <th>Trạng thái</th>
                  <th>Bắt đầu</th>
                  <th>Kết thúc</th>
                  <th>Quãng đường</th>
                  <th>Thời lượng / Ghi chú</th>
                </tr>
              </thead>
              <tbody>
                {tripPagination.paginatedItems.map((t) => (
                  <tr key={`${t.vehicleId}-${t.id}`}>
                    <td>
                      <div className="mono" style={{ fontWeight: 700, color: 'var(--accent-blue)' }}>
                        {t.vehiclePlate}
                      </div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-dim)' }}>{t.brandModel}</div>
                    </td>
                    <td style={{ fontWeight: 600, color: 'var(--text-main)' }}>
                      {t.driverName || '—'}
                    </td>
                    <td>{getTripStatusBadge(t.status)}</td>
                    <td style={{ fontSize: '0.8125rem', color: 'var(--text-muted)' }}>
                      <div>{formatDateTime(t.startedAt)}</div>
                      <div className="mono" style={{ fontSize: '0.72rem', color: 'var(--text-dim)' }}>
                        Odo đầu: {t.startOdometer?.toLocaleString('vi-VN')} km
                      </div>
                    </td>
                    <td style={{ fontSize: '0.8125rem', color: 'var(--text-muted)' }}>
                      <div>{formatDateTime(t.endedAt)}</div>
                      {t.endOdometer !== undefined && t.endOdometer !== null && (
                        <div className="mono" style={{ fontSize: '0.72rem', color: 'var(--text-dim)' }}>
                          Odo cuối: {t.endOdometer.toLocaleString('vi-VN')} km
                        </div>
                      )}
                    </td>
                    <td className="mono" style={{ fontWeight: 700, color: 'var(--text-main)' }}>
                      {t.distanceKm !== undefined && t.distanceKm !== null
                        ? `${t.distanceKm.toLocaleString('vi-VN')} km`
                        : '—'}
                    </td>
                    <td style={{ fontSize: '0.8125rem', color: 'var(--text-muted)', maxWidth: '220px' }}>
                      <div style={{ fontWeight: 600, color: 'var(--text-main)' }}>{formatDuration(t.durationMinutes)}</div>
                      {t.notes && (
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-dim)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={t.notes}>
                          {t.notes}
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div style={{ marginTop: '1rem' }}>
            <Pagination
              currentPage={tripPagination.currentPage}
              totalPages={tripPagination.totalPages}
              totalItems={tripPagination.totalItems}
              pageSize={tripPagination.pageSize}
              onPageChange={tripPagination.setCurrentPage}
              onPageSizeChange={tripPagination.setPageSize}
              itemLabel="chuyến đi"
            />
          </div>
          </>
        )}
      </div>

      <ReturnVehicleModal
        isOpen={Boolean(returningVehicle)}
        onClose={() => setReturningVehicle(null)}
        vehicle={returningVehicle}
        onReturn={handleReturnSubmit}
        isDriver={isDriver}
      />

      <AssignDriverModal
        isOpen={Boolean(assigningVehicle)}
        onClose={() => setAssigningVehicle(null)}
        vehicle={assigningVehicle}
        drivers={drivers}
        driversStatus={driversStatus}
        onRetryDrivers={loadDrivers}
        onAssign={handleAssignSubmit}
      />
    </div>
  );
};

export default TripsPage;
