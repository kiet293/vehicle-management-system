import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { reportService } from '../services/reportService';
import { costService } from '../../cost/services/costService';
import { vehicleService } from '../../vehicle/services/vehicleService';
import { userService } from '../../user/services/userService';
import {
  MAINTENANCE_INTERVAL_KM,
  MAINTENANCE_WARNING_KM,
  getKmSinceLastMaintenance,
  isMaintenanceDue,
  isMaintenanceDueSoon,
} from '../../vehicle/utils/vehicleFormat';
import {
  ReportSummary,
  MonthlyTrend,
  CostByType,
  TopVehicle,
  Cost,
  Vehicle,
  VehicleTrip,
  VehicleType,
  User,
} from '../../../types';
import { useToast } from '../../../context/ToastContext';
import { Skeleton, TableSkeleton } from '../../../components/common/Skeleton';
import {
  Car,
  Clock,
  Wrench,
  DollarSign,
  TrendingUp,
  TrendingDown,
  Calendar,
  Award,
  RotateCcw,
  ArrowUpRight,
  PieChart,
  BarChart3,
  Info,
  Receipt,
  Plus,
  AlertTriangle,
  FileText,
} from 'lucide-react';

type PeriodKey = 'today' | 'yesterday' | '7days' | 'this_month' | 'last_month' | 'this_year' | 'custom_date';

const PERIOD_OPTIONS: { key: PeriodKey; label: string }[] = [
  { key: 'today', label: 'Hôm nay' },
  { key: 'yesterday', label: 'Hôm qua' },
  { key: '7days', label: '7 ngày' },
  { key: 'this_month', label: 'Tháng này' },
  { key: 'last_month', label: 'Tháng trước' },
  { key: 'this_year', label: 'Năm nay' },
  { key: 'custom_date', label: 'Ngày cụ thể' },
];

const formatIsoDate = (d: Date): string => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

const formatDisplayDate = (iso: string): string => {
  const [y, m, d] = iso.split('-');
  if (!y || !m || !d) return iso;
  return `${d}/${m}/${y}`;
};

const formatShortMoney = (value: number): string => {
  if (value >= 1_000_000) {
    return `${(value / 1_000_000).toFixed(1)}M`;
  }
  if (value >= 1_000) {
    return `${Math.round(value / 1_000)}K`;
  }
  return String(Math.round(value));
};

const COST_TYPE_META: Record<string, { label: string; color: string }> = {
  FUEL: { label: 'Nhiên liệu', color: '#3b82f6' },
  TOLL: { label: 'Vé cầu đường', color: '#f59e0b' },
  MAINTENANCE: { label: 'Bảo dưỡng & Sửa chữa', color: '#8b5cf6' },
  INSURANCE: { label: 'Bảo hiểm', color: '#10b981' },
  OTHER: { label: 'Chi phí khác', color: '#64748b' },
};

const VEHICLE_TYPE_META: Record<VehicleType, { label: string; color: string }> = {
  SEDAN: { label: 'Xe Sedan', color: '#3b82f6' },
  SUV: { label: 'Xe SUV', color: '#10b981' },
  PICKUP: { label: 'Xe Bán tải', color: '#f59e0b' },
  VAN: { label: 'Xe Van / Chở khách', color: '#8b5cf6' },
  TRUCK: { label: 'Xe Tải', color: '#06b6d4' },
};

const formatTripTime = (iso?: string): { time: string; date: string } => {
  if (!iso) return { time: '', date: '—' };
  try {
    const d = new Date(iso);
    const time = d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
    const date = d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
    return { time, date };
  } catch {
    return { time: '', date: iso };
  }
};

interface RecentTripRow extends VehicleTrip {
  brandModel: string;
  driverPhone?: string;
}

export const DashboardPage: React.FC = () => {
  const { showToast } = useToast();
  const navigate = useNavigate();
  const currentYear = new Date().getFullYear();
  const [selectedYear, setSelectedYear] = useState<number>(currentYear >= 2024 && currentYear <= 2026 ? currentYear : 2026);
  const [selectedPeriod, setSelectedPeriod] = useState<PeriodKey>('this_month');
  const [customDate, setCustomDate] = useState<string>(formatIsoDate(new Date()));
  const [chartTab, setChartTab] = useState<'period' | 'annual'>('period');

  const [isLoading, setIsLoading] = useState(true);
  const [isPeriodLoading, setIsPeriodLoading] = useState(false);
  const [hasError, setHasError] = useState(false);

  // Report service data states
  const [summary, setSummary] = useState<ReportSummary | null>(null);
  const [monthlyTrends, setMonthlyTrends] = useState<MonthlyTrend[]>([]);
  const [costByType, setCostByType] = useState<CostByType[]>([]);
  const [topVehicles, setTopVehicles] = useState<TopVehicle[]>([]);

  // Live fleet, drivers & period/annual costs & trips
  const [periodCosts, setPeriodCosts] = useState<Cost[]>([]);
  const [annualCosts, setAnnualCosts] = useState<Cost[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [recentTrips, setRecentTrips] = useState<RecentTripRow[]>([]);
  const [driversCount, setDriversCount] = useState<number>(0);

  // Interactive hover states
  const [hoveredBarKey, setHoveredBarKey] = useState<string | null>(null);
  const [hoveredDonutType, setHoveredDonutType] = useState<string | null>(null);
  const [hoveredVehicleType, setHoveredVehicleType] = useState<string | null>(null);

  const periodRange = useMemo(() => {
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    switch (selectedPeriod) {
      case 'today': {
        const iso = formatIsoDate(today);
        return { fromDate: iso, toDate: iso, label: 'Hôm nay' };
      }
      case 'yesterday': {
        const yest = new Date(today);
        yest.setDate(today.getDate() - 1);
        const iso = formatIsoDate(yest);
        return { fromDate: iso, toDate: iso, label: 'Hôm qua' };
      }
      case '7days': {
        const start = new Date(today);
        start.setDate(today.getDate() - 6);
        return { fromDate: formatIsoDate(start), toDate: formatIsoDate(today), label: '7 ngày gần đây' };
      }
      case 'this_month': {
        const start = new Date(now.getFullYear(), now.getMonth(), 1);
        const end = new Date(now.getFullYear(), now.getMonth() + 1, 0);
        return { fromDate: formatIsoDate(start), toDate: formatIsoDate(end), label: 'Tháng này' };
      }
      case 'last_month': {
        const start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
        const end = new Date(now.getFullYear(), now.getMonth(), 0);
        return { fromDate: formatIsoDate(start), toDate: formatIsoDate(end), label: 'Tháng trước' };
      }
      case 'this_year': {
        return { fromDate: `${selectedYear}-01-01`, toDate: `${selectedYear}-12-31`, label: `Năm ${selectedYear}` };
      }
      case 'custom_date': {
        const iso = customDate || formatIsoDate(today);
        return { fromDate: iso, toDate: iso, label: `Ngày ${formatDisplayDate(iso)}` };
      }
    }
  }, [selectedPeriod, customDate, selectedYear]);

  const fetchDashboardData = useCallback(async () => {
    setIsLoading(true);
    setHasError(false);
    try {
      const [sumRes, trendRes, typeRes, topRes, vehRes, usersRes, annualCostRes] = await Promise.allSettled([
        reportService.getSummary(selectedYear),
        reportService.getMonthlyTrends(selectedYear),
        reportService.getCostByType(selectedYear),
        reportService.getTopVehicles(5, selectedYear),
        vehicleService.getVehicles(),
        userService.getUsers('DRIVER'),
        costService.getCosts(undefined, undefined, `${selectedYear}-01-01`, `${selectedYear}-12-31`),
      ]);

      if (sumRes.status === 'fulfilled') setSummary(sumRes.value);
      if (trendRes.status === 'fulfilled') setMonthlyTrends(trendRes.value);
      if (typeRes.status === 'fulfilled') setCostByType(typeRes.value);
      if (topRes.status === 'fulfilled') setTopVehicles(topRes.value);
      if (annualCostRes.status === 'fulfilled') setAnnualCosts(annualCostRes.value);

      const phoneByDriverId: Record<number, string> = {};
      if (usersRes.status === 'fulfilled') {
        const drivers: User[] = usersRes.value;
        setDriversCount(drivers.filter((d) => d.status === 'ACTIVE').length);
        drivers.forEach((d) => {
          if (d.phone) phoneByDriverId[d.id] = d.phone;
        });
      }

      if (vehRes.status === 'fulfilled') {
        const vehList = vehRes.value;
        setVehicles(vehList);

        // Fetch fleet trips for recent trips table
        const tripResults = await Promise.allSettled(
          vehList.map((v) =>
            vehicleService.getTrips(v.id).then((list) =>
              list.map((t) => ({
                ...t,
                brandModel: `${v.brand} ${v.model}`,
                driverPhone: t.driverId ? phoneByDriverId[t.driverId] : undefined,
              }))
            )
          )
        );
        const mergedTrips: RecentTripRow[] = [];
        tripResults.forEach((r) => {
          if (r.status === 'fulfilled') mergedTrips.push(...r.value);
        });
        mergedTrips.sort((a, b) => (b.startedAt || '').localeCompare(a.startedAt || '') || b.id - a.id);
        setRecentTrips(mergedTrips.slice(0, 5));
      }

      const allFailed =
        sumRes.status === 'rejected' &&
        trendRes.status === 'rejected' &&
        typeRes.status === 'rejected' &&
        topRes.status === 'rejected';

      if (allFailed) {
        setHasError(true);
        showToast('error', 'Không thể nạp dữ liệu thống kê từ máy chủ');
      } else if (
        sumRes.status === 'rejected' ||
        trendRes.status === 'rejected' ||
        typeRes.status === 'rejected' ||
        topRes.status === 'rejected'
      ) {
        showToast('warning', 'Một số dữ liệu thống kê tạm thời chưa khả dụng');
      }
    } catch {
      setHasError(true);
      showToast('error', 'Không thể tải toàn bộ dữ liệu bảng điều khiển');
    } finally {
      setIsLoading(false);
    }
  }, [selectedYear, showToast]);

  const fetchPeriodCosts = useCallback(async () => {
    setIsPeriodLoading(true);
    try {
      const list = await costService.getCosts(undefined, undefined, periodRange.fromDate, periodRange.toDate);
      setPeriodCosts(list);
    } catch {
      setPeriodCosts([]);
    } finally {
      setIsPeriodLoading(false);
    }
  }, [periodRange.fromDate, periodRange.toDate]);

  useEffect(() => {
    void fetchDashboardData();
  }, [fetchDashboardData]);

  useEffect(() => {
    void fetchPeriodCosts();
  }, [fetchPeriodCosts]);

  const handleSelectPeriod = (key: PeriodKey) => {
    setSelectedPeriod(key);
    if (key === 'this_year') {
      setChartTab('annual');
    } else {
      setChartTab('period');
    }
  };

  // Aggregated annual & period metrics
  const annualTotalCost = useMemo(
    () => monthlyTrends.reduce((acc, item) => acc + Number(item.amount || 0), 0),
    [monthlyTrends]
  );

  const periodTotalCost = useMemo(
    () => periodCosts.reduce((acc, item) => acc + Number(item.amount || 0), 0),
    [periodCosts]
  );

  const maintenanceDueVehicles = useMemo(
    () => vehicles.filter((v) => v.maintenanceDue || v.status === 'MAINTENANCE'),
    [vehicles]
  );

  const activeTripsVehicles = useMemo(
    () => vehicles.filter((v) => v.status === 'IN_USE'),
    [vehicles]
  );

  // Build daily chart points for selected period
  const dailyChartData = useMemo(() => {
    const start = new Date(periodRange.fromDate + 'T00:00:00');
    const end = new Date(periodRange.toDate + 'T00:00:00');
    const grouped: Record<string, { date: string; amount: number; count: number }> = {};

    // Populate contiguous days when range <= 31 days
    const diffDays = Math.round((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)) + 1;
    if (diffDays > 0 && diffDays <= 31) {
      for (let i = 0; i < diffDays; i++) {
        const d = new Date(start);
        d.setDate(start.getDate() + i);
        const iso = formatIsoDate(d);
        grouped[iso] = { date: iso, amount: 0, count: 0 };
      }
    }

    periodCosts.forEach((c) => {
      const iso = (c.costDate || '').slice(0, 10);
      if (!iso) return;
      if (!grouped[iso]) {
        grouped[iso] = { date: iso, amount: 0, count: 0 };
      }
      grouped[iso].amount += Number(c.amount || 0);
      grouped[iso].count += 1;
    });

    return Object.values(grouped).sort((a, b) => a.date.localeCompare(b.date));
  }, [periodCosts, periodRange.fromDate, periodRange.toDate]);

  const activeChartSeries = useMemo(() => {
    if (chartTab === 'annual') {
      return monthlyTrends.map((t) => ({
        key: `m-${t.month}`,
        label: t.monthLabel,
        fullLabel: `Tháng ${String(t.month).padStart(2, '0')}/${selectedYear}`,
        amount: Number(t.amount || 0),
        count: t.count || 0,
      }));
    }
    return dailyChartData.map((d) => ({
      key: `d-${d.date}`,
      label: d.date.slice(8, 10) + '/' + d.date.slice(5, 7),
      fullLabel: formatDisplayDate(d.date),
      amount: d.amount,
      count: d.count,
    }));
  }, [chartTab, monthlyTrends, dailyChartData, selectedYear]);

  const maxChartAmount = useMemo(
    () => Math.max(...activeChartSeries.map((s) => s.amount), 1),
    [activeChartSeries]
  );

  const chartTotalAmount = useMemo(
    () => activeChartSeries.reduce((sum, s) => sum + s.amount, 0),
    [activeChartSeries]
  );

  const chartPeakPoint = useMemo(() => {
    if (activeChartSeries.length === 0) return null;
    return activeChartSeries.reduce((best, cur) => (cur.amount > best.amount ? cur : best), activeChartSeries[0]);
  }, [activeChartSeries]);

  const hoveredBarItem = useMemo(
    () => activeChartSeries.find((s) => s.key === hoveredBarKey) || null,
    [activeChartSeries, hoveredBarKey]
  );

  // Donut chart geometry
  const donutTotal = useMemo(
    () => costByType.reduce((acc, item) => acc + Number(item.amount || 0), 0),
    [costByType]
  );

  const donutSegments = useMemo(() => {
    const radius = 56;
    const circumference = 2 * Math.PI * radius;
    let accumulated = 0;

    return costByType
      .filter((item) => item.percentage > 0)
      .map((item) => {
        const sliceLen = (item.percentage / 100) * circumference;
        const segment = {
          ...item,
          circumference,
          dashArray: `${sliceLen} ${circumference - sliceLen}`,
          dashOffset: -accumulated,
        };
        accumulated += sliceLen;
        return segment;
      });
  }, [costByType]);

  const recentPeriodCosts = useMemo(
    () =>
      [...periodCosts]
        .sort((a, b) => (b.costDate || '').localeCompare(a.costDate || '') || b.id - a.id)
        .slice(0, 5),
    [periodCosts]
  );

  // Vehicle Type breakdown (for full-width Donut + Summary Table)
  const vehicleTypeBreakdown = useMemo(() => {
    const vehicleTypeById: Record<number, VehicleType> = {};
    const vehicleCountByType: Record<string, number> = {};

    vehicles.forEach((v) => {
      vehicleTypeById[v.id] = v.vehicleType;
      vehicleCountByType[v.vehicleType] = (vehicleCountByType[v.vehicleType] || 0) + 1;
    });

    const sourceCosts = annualCosts.length > 0 ? annualCosts : periodCosts;
    const costSumByType: Record<string, { amount: number; count: number }> = {};

    sourceCosts.forEach((c) => {
      const vt = vehicleTypeById[c.vehicleId] || 'SEDAN';
      if (!costSumByType[vt]) costSumByType[vt] = { amount: 0, count: 0 };
      costSumByType[vt].amount += Number(c.amount || 0);
      costSumByType[vt].count += 1;
    });

    const allTypes = Array.from(
      new Set([...Object.keys(vehicleCountByType), ...Object.keys(costSumByType)])
    ) as VehicleType[];

    const totalCost = allTypes.reduce((sum, vt) => sum + (costSumByType[vt]?.amount || 0), 0);
    const totalVehiclesCount = allTypes.reduce((sum, vt) => sum + (vehicleCountByType[vt] || 0), 0);

    return allTypes
      .map((vt) => {
        const meta = VEHICLE_TYPE_META[vt] || { label: vt, color: '#3b82f6' };
        const amount = costSumByType[vt]?.amount || 0;
        const receiptCount = costSumByType[vt]?.count || 0;
        const vehicleCount = vehicleCountByType[vt] || 0;
        const percentage =
          totalCost > 0
            ? Math.round((amount / totalCost) * 1000) / 10
            : totalVehiclesCount > 0
            ? Math.round((vehicleCount / totalVehiclesCount) * 1000) / 10
            : 0;
        return {
          type: vt,
          label: meta.label,
          color: meta.color,
          vehicleCount,
          receiptCount,
          amount,
          percentage,
        };
      })
      .sort((a, b) => b.amount - a.amount || b.vehicleCount - a.vehicleCount);
  }, [vehicles, annualCosts, periodCosts]);

  const vehicleTypeDonutSegments = useMemo(() => {
    const radius = 64;
    const circumference = 2 * Math.PI * radius;
    let accumulated = 0;

    return vehicleTypeBreakdown
      .filter((item) => item.percentage > 0)
      .map((item) => {
        const sliceLen = (item.percentage / 100) * circumference;
        const seg = {
          ...item,
          dashArray: `${sliceLen} ${circumference - sliceLen}`,
          dashOffset: -accumulated,
        };
        accumulated += sliceLen;
        return seg;
      });
  }, [vehicleTypeBreakdown]);

  const vehicleTypeTotals = useMemo(() => {
    return vehicleTypeBreakdown.reduce(
      (acc, cur) => ({
        vehicleCount: acc.vehicleCount + cur.vehicleCount,
        receiptCount: acc.receiptCount + cur.receiptCount,
        amount: acc.amount + cur.amount,
      }),
      { vehicleCount: 0, receiptCount: 0, amount: 0 }
    );
  }, [vehicleTypeBreakdown]);

  const maintenanceReminders = useMemo(() => {
    return vehicles
      .filter((v) => v.status !== 'DECOMMISSIONED')
      .map((v) => {
        const sinceMaint = getKmSinceLastMaintenance(v);
        return { vehicle: v, sinceMaint };
      })
      .filter((item) =>
        item.vehicle.status === 'MAINTENANCE' ||
        item.vehicle.maintenanceDue ||
        item.sinceMaint >= MAINTENANCE_WARNING_KM
      )
      .sort((a, b) => b.sinceMaint - a.sinceMaint);
  }, [vehicles]);

  const totalVehicles = summary?.totalVehicles ?? vehicles.length;
  const availableVehicles = summary?.availableVehicles ?? vehicles.filter((v) => v.status === 'AVAILABLE').length;
  const inUseVehicles = summary?.inUseVehicles ?? activeTripsVehicles.length;
  const maintenanceVehicles = summary?.maintenanceVehicles ?? vehicles.filter((v) => v.status === 'MAINTENANCE').length;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.35rem' }}>
      {/* Period Filter & Quick Action Bar */}
      <div className="period-filter-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.625rem', flexWrap: 'wrap' }}>
            <span style={{ fontSize: '0.875rem', fontWeight: 600, color: 'var(--text-muted)' }}>
              Báo cáo:
            </span>
            <span style={{ fontSize: '0.875rem', fontWeight: 700, color: 'var(--accent-blue)' }}>
              {periodRange.label}
            </span>
            <span style={{ fontSize: '0.75rem', color: 'var(--text-dim)' }}>
              ({formatDisplayDate(periodRange.fromDate)} &rarr; {formatDisplayDate(periodRange.toDate)})
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.375rem',
                padding: '0.35rem 0.75rem',
                borderRadius: '8px',
                background: 'var(--bg-pill)',
                border: '1px solid var(--border-color)',
              }}
            >
              <Calendar size={15} color="var(--accent-blue)" />
              <span style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-muted)' }}>Năm:</span>
              <select
                value={selectedYear}
                onChange={(e) => setSelectedYear(Number(e.target.value))}
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: 'var(--text-main)',
                  fontWeight: 700,
                  fontSize: '0.8125rem',
                  outline: 'none',
                  cursor: 'pointer',
                }}
              >
                <option value={2026} style={{ background: 'var(--bg-modal)', color: 'var(--text-main)' }}>2026</option>
                <option value={2025} style={{ background: 'var(--bg-modal)', color: 'var(--text-main)' }}>2025</option>
                <option value={2024} style={{ background: 'var(--bg-modal)', color: 'var(--text-main)' }}>2024</option>
              </select>
            </div>

            <button
              type="button"
              onClick={() => navigate('/costs')}
              className="btn btn-primary btn-sm"
            >
              <Plus size={15} /> Kê khai chi phí
            </button>

            <button
              type="button"
              onClick={() => {
                void fetchDashboardData();
                void fetchPeriodCosts();
              }}
              className="btn btn-secondary btn-icon"
              title="Làm mới số liệu"
              style={{ width: '34px', height: '34px' }}
            >
              <RotateCcw size={15} />
            </button>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.625rem', flexWrap: 'wrap' }}>
          <span style={{ fontSize: '0.8125rem', fontWeight: 600, color: 'var(--text-dim)' }}>
            Chọn kỳ:
          </span>
          <div className="period-pill-bar">
            {PERIOD_OPTIONS.map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => handleSelectPeriod(opt.key)}
                className={`period-pill ${selectedPeriod === opt.key ? 'active' : ''}`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {selectedPeriod === 'custom_date' && (
            <input
              type="date"
              value={customDate}
              onChange={(e) => setCustomDate(e.target.value)}
              className="form-input"
              style={{ width: 'auto', minHeight: '34px', padding: '0.25rem 0.625rem', fontSize: '0.8125rem' }}
            />
          )}
        </div>
      </div>

      {/* Error state */}
      {hasError && (
        <div
          className="glass-panel"
          style={{
            padding: '1.25rem 1.5rem',
            background: 'rgba(244, 63, 94, 0.08)',
            border: '1px solid rgba(244, 63, 94, 0.3)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            borderRadius: '14px',
            gap: '1rem',
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', color: 'var(--accent-rose)' }}>
            <Info size={20} />
            <span>Không thể nạp dữ liệu thống kê từ máy chủ. Bấm nút bên cạnh để thử lại.</span>
          </div>
          <button onClick={fetchDashboardData} className="btn btn-secondary btn-sm">
            <RotateCcw size={14} /> Thử lại
          </button>
        </div>
      )}

      {/* 6 Metric KPI Cards (3x2 grid with colored top accent stripe) */}
      <div className="kpi-grid-6">
        {/* Card 1: Period Cost */}
        <Link
          to="/costs"
          className="kpi-accent-card"
          style={{ '--kpi-accent': '#f59e0b' } as React.CSSProperties}
        >
          <div
            className="kpi-accent-icon"
            style={{ background: 'rgba(245, 158, 11, 0.14)', color: 'var(--accent-amber)' }}
          >
            <Receipt size={22} />
          </div>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div className="mono" style={{ fontSize: '1.35rem', fontWeight: 800, color: 'var(--text-main)', lineHeight: 1.2 }}>
              {isPeriodLoading ? (
                <Skeleton width="120px" height="28px" />
              ) : (
                `${periodTotalCost.toLocaleString('vi-VN')} ₫`
              )}
            </div>
            <div style={{ fontSize: '0.8125rem', fontWeight: 600, color: 'var(--text-muted)', marginTop: '0.2rem' }}>
              Chi phí ({periodRange.label})
            </div>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-dim)', marginTop: '0.15rem' }}>
              {periodCosts.length} phiếu chi trong kỳ lọc
            </div>
          </div>
        </Link>

        {/* Card 2: Current Month Cost */}
        <div
          className="kpi-accent-card"
          style={{ '--kpi-accent': '#3b82f6' } as React.CSSProperties}
        >
          <div
            className="kpi-accent-icon"
            style={{ background: 'rgba(59, 130, 246, 0.14)', color: 'var(--accent-blue)' }}
          >
            <DollarSign size={22} />
          </div>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div className="mono" style={{ fontSize: '1.35rem', fontWeight: 800, color: 'var(--text-main)', lineHeight: 1.2 }}>
              {isLoading ? (
                <Skeleton width="125px" height="28px" />
              ) : (
                `${Number(summary?.currentMonthCost || 0).toLocaleString('vi-VN')} ₫`
              )}
            </div>
            <div style={{ fontSize: '0.8125rem', fontWeight: 600, color: 'var(--text-muted)', marginTop: '0.2rem' }}>
              Chi phí tháng này
            </div>
            <div style={{ fontSize: '0.75rem', marginTop: '0.15rem', display: 'flex', alignItems: 'center', gap: '4px', flexWrap: 'wrap' }}>
              {(summary?.costChangePercentage || 0) >= 0 ? (
                <span style={{ color: 'var(--accent-rose)', display: 'inline-flex', alignItems: 'center', gap: '2px', fontWeight: 700 }}>
                  <TrendingUp size={13} /> +{summary?.costChangePercentage || 0}%
                </span>
              ) : (
                <span style={{ color: 'var(--accent-emerald)', display: 'inline-flex', alignItems: 'center', gap: '2px', fontWeight: 700 }}>
                  <TrendingDown size={13} /> {summary?.costChangePercentage || 0}%
                </span>
              )}
              <span style={{ color: 'var(--text-dim)' }}>
                so với {Number(summary?.previousMonthCost || 0).toLocaleString('vi-VN')} ₫
              </span>
            </div>
          </div>
        </div>

        {/* Card 3: Annual Cost */}
        <div
          className="kpi-accent-card"
          style={{ '--kpi-accent': '#06b6d4' } as React.CSSProperties}
        >
          <div
            className="kpi-accent-icon"
            style={{ background: 'rgba(6, 182, 212, 0.14)', color: 'var(--accent-cyan)' }}
          >
            <BarChart3 size={22} />
          </div>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div className="mono" style={{ fontSize: '1.35rem', fontWeight: 800, color: 'var(--text-main)', lineHeight: 1.2 }}>
              {isLoading ? (
                <Skeleton width="130px" height="28px" />
              ) : (
                `${annualTotalCost.toLocaleString('vi-VN')} ₫`
              )}
            </div>
            <div style={{ fontSize: '0.8125rem', fontWeight: 600, color: 'var(--text-muted)', marginTop: '0.2rem' }}>
              Tổng chi phí năm {selectedYear}
            </div>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-dim)', marginTop: '0.15rem' }}>
              TB: {Math.round(annualTotalCost / 12).toLocaleString('vi-VN')} ₫/tháng
            </div>
          </div>
        </div>

        {/* Card 4: Available Vehicles */}
        <Link
          to="/vehicles?status=AVAILABLE"
          className="kpi-accent-card"
          style={{ '--kpi-accent': '#10b981' } as React.CSSProperties}
          title="Xem danh sách xe sẵn sàng"
        >
          <div
            className="kpi-accent-icon"
            style={{ background: 'rgba(16, 185, 129, 0.14)', color: 'var(--accent-emerald)' }}
          >
            <Car size={22} />
          </div>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ fontSize: '1.45rem', fontWeight: 800, color: 'var(--text-main)', lineHeight: 1.2 }}>
                {isLoading ? <Skeleton width="50px" height="28px" /> : availableVehicles}
              </span>
              <ArrowUpRight size={15} color="var(--accent-emerald)" />
            </div>
            <div style={{ fontSize: '0.8125rem', fontWeight: 600, color: 'var(--text-muted)', marginTop: '0.2rem' }}>
              Xe sẵn sàng
            </div>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-dim)', marginTop: '0.15rem' }}>
              Tổng {totalVehicles} xe • Sẵn sàng {totalVehicles ? Math.round((availableVehicles / totalVehicles) * 100) : 0}%
            </div>
          </div>
        </Link>

        {/* Card 5: In-use Vehicles & Active Drivers */}
        <Link
          to="/trips"
          className="kpi-accent-card"
          style={{ '--kpi-accent': '#8b5cf6' } as React.CSSProperties}
          title="Xem lịch trình các xe đang thực hiện chuyến"
        >
          <div
            className="kpi-accent-icon"
            style={{ background: 'rgba(139, 92, 246, 0.14)', color: 'var(--accent-purple)' }}
          >
            <Clock size={22} />
          </div>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ fontSize: '1.45rem', fontWeight: 800, color: 'var(--text-main)', lineHeight: 1.2 }}>
                {isLoading ? <Skeleton width="50px" height="28px" /> : inUseVehicles}
              </span>
              <ArrowUpRight size={15} color="var(--accent-purple)" />
            </div>
            <div style={{ fontSize: '0.8125rem', fontWeight: 600, color: 'var(--text-muted)', marginTop: '0.2rem' }}>
              Xe đang thực hiện chuyến
            </div>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-dim)', marginTop: '0.15rem', display: 'flex', alignItems: 'center', gap: '4px' }}>
              <span>Công suất: {totalVehicles ? Math.round((inUseVehicles / totalVehicles) * 100) : 0}%</span>
              {driversCount > 0 && <span>• {driversCount} tài xế</span>}
            </div>
          </div>
        </Link>

        {/* Card 6: Maintenance Vehicles */}
        <Link
          to="/maintenance"
          className="kpi-accent-card"
          style={{ '--kpi-accent': '#f43f5e' } as React.CSSProperties}
          title="Xem chi tiết xe bảo dưỡng & đến hạn"
        >
          <div
            className="kpi-accent-icon"
            style={{ background: 'rgba(244, 63, 94, 0.14)', color: 'var(--accent-rose)' }}
          >
            <Wrench size={22} />
          </div>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ fontSize: '1.45rem', fontWeight: 800, color: 'var(--text-main)', lineHeight: 1.2 }}>
                {isLoading ? <Skeleton width="50px" height="28px" /> : maintenanceVehicles}
              </span>
              <ArrowUpRight size={15} color="var(--accent-rose)" />
            </div>
            <div style={{ fontSize: '0.8125rem', fontWeight: 600, color: 'var(--text-muted)', marginTop: '0.2rem' }}>
              Xe đang bảo dưỡng
            </div>
            <div style={{ fontSize: '0.75rem', color: maintenanceDueVehicles.length > 0 ? 'var(--accent-amber)' : 'var(--text-dim)', marginTop: '0.15rem', fontWeight: maintenanceDueVehicles.length > 0 ? 600 : 400 }}>
              {maintenanceDueVehicles.length > 0
                ? `${maintenanceDueVehicles.length} xe cần chú ý / đến hạn`
                : 'Tất cả xe vận hành ổn định'}
            </div>
          </div>
        </Link>
      </div>

      {/* Main Charts Row */}
      <div className="responsive-charts-grid">
        {/* Left: Daily / Monthly Cost Chart with Y-axis & gridlines */}
        <div className="glass-panel" style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.75rem', flexWrap: 'wrap' }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <div
                  style={{
                    width: '30px',
                    height: '30px',
                    borderRadius: '8px',
                    background: 'rgba(59, 130, 246, 0.14)',
                    color: 'var(--accent-blue)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <BarChart3 size={17} />
                </div>
                <h3 style={{ fontSize: '1.0625rem', fontWeight: 700, margin: 0, color: 'var(--text-main)' }}>
                  {chartTab === 'period'
                    ? `Chi phí theo ngày (${periodRange.label})`
                    : `Xu hướng chi phí 12 tháng (${selectedYear})`}
                </h3>
              </div>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-dim)', marginTop: '0.4rem', display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                <span>
                  Tổng chi: <strong style={{ color: 'var(--accent-blue)' }}>{chartTotalAmount.toLocaleString('vi-VN')} ₫</strong>
                </span>
                <span>•</span>
                <span>
                  Cao nhất:{' '}
                  <strong style={{ color: 'var(--accent-emerald)' }}>
                    {chartPeakPoint && chartPeakPoint.amount > 0
                      ? `${chartPeakPoint.fullLabel} (${chartPeakPoint.amount.toLocaleString('vi-VN')} ₫)`
                      : '0 ₫'}
                  </strong>
                </span>
              </div>
            </div>

            <div style={{ display: 'flex', gap: '0.35rem', background: 'var(--bg-pill)', padding: '3px', borderRadius: '9px', border: '1px solid var(--border-color)' }}>
              <button
                type="button"
                onClick={() => setChartTab('period')}
                style={{
                  padding: '0.3rem 0.65rem',
                  fontSize: '0.75rem',
                  fontWeight: 600,
                  borderRadius: '7px',
                  border: 'none',
                  cursor: 'pointer',
                  background: chartTab === 'period' ? 'var(--bg-card)' : 'transparent',
                  color: chartTab === 'period' ? 'var(--accent-blue)' : 'var(--text-muted)',
                  boxShadow: chartTab === 'period' ? 'var(--shadow-sm)' : 'none',
                }}
              >
                Theo kỳ lọc
              </button>
              <button
                type="button"
                onClick={() => setChartTab('annual')}
                style={{
                  padding: '0.3rem 0.65rem',
                  fontSize: '0.75rem',
                  fontWeight: 600,
                  borderRadius: '7px',
                  border: 'none',
                  cursor: 'pointer',
                  background: chartTab === 'annual' ? 'var(--bg-card)' : 'transparent',
                  color: chartTab === 'annual' ? 'var(--accent-blue)' : 'var(--text-muted)',
                  boxShadow: chartTab === 'annual' ? 'var(--shadow-sm)' : 'none',
                }}
              >
                12 tháng ({selectedYear})
              </button>
            </div>
          </div>

          {/* Hover status bar */}
          <div style={{ minHeight: '24px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '0.75rem' }}>
            <span style={{ color: 'var(--text-dim)' }}>Đơn vị: VNĐ (di chuột vào cột để xem chi tiết)</span>
            {hoveredBarItem && (
              <span
                className="mono"
                style={{
                  background: 'rgba(59, 130, 246, 0.12)',
                  border: '1px solid rgba(59, 130, 246, 0.35)',
                  padding: '0.2rem 0.6rem',
                  borderRadius: '6px',
                  color: 'var(--accent-blue)',
                  fontWeight: 700,
                }}
              >
                {hoveredBarItem.fullLabel}: {hoveredBarItem.amount.toLocaleString('vi-VN')} ₫ ({hoveredBarItem.count} phiếu)
              </span>
            )}
          </div>

          {(chartTab === 'annual' ? isLoading : isPeriodLoading) ? (
            <Skeleton height="230px" borderRadius="12px" />
          ) : activeChartSeries.length === 0 ? (
            <div style={{ height: '230px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-dim)', fontSize: '0.875rem' }}>
              Chưa có dữ liệu chi phí trong kỳ đã chọn
            </div>
          ) : (
            <div style={{ display: 'flex', gap: '0.625rem', height: '235px', alignItems: 'stretch' }}>
              {/* Y-axis ticks */}
              <div
                className="mono"
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  paddingBottom: '26px',
                  fontSize: '0.6875rem',
                  color: 'var(--text-dim)',
                  textAlign: 'right',
                  minWidth: '40px',
                  userSelect: 'none',
                }}
              >
                <span>{formatShortMoney(maxChartAmount)}</span>
                <span>{formatShortMoney(maxChartAmount * 0.75)}</span>
                <span>{formatShortMoney(maxChartAmount * 0.5)}</span>
                <span>{formatShortMoney(maxChartAmount * 0.25)}</span>
                <span>0</span>
              </div>

              {/* Bars + horizontal gridlines */}
              <div style={{ flex: 1, position: 'relative', display: 'flex', flexDirection: 'column', minWidth: 0 }}>
                {/* Dashed grid lines */}
                <div
                  style={{
                    position: 'absolute',
                    inset: '0 0 26px 0',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    pointerEvents: 'none',
                  }}
                >
                  {[0, 1, 2, 3, 4].map((idx) => (
                    <div
                      key={idx}
                      style={{
                        borderBottom: idx === 4 ? '1px solid var(--border-color)' : '1px dashed var(--grid-line)',
                        width: '100%',
                      }}
                    />
                  ))}
                </div>

                {/* Bar columns */}
                <div
                  style={{
                    flex: 1,
                    display: 'flex',
                    alignItems: 'flex-end',
                    gap: activeChartSeries.length > 20 ? '3px' : '8px',
                    paddingBottom: '26px',
                    position: 'relative',
                    zIndex: 1,
                    overflowX: 'auto',
                  }}
                >
                  {activeChartSeries.map((point, index) => {
                    const heightPct = point.amount > 0 ? Math.max(Math.round((point.amount / maxChartAmount) * 100), 4) : 2;
                    const isHovered = hoveredBarKey === point.key;
                    const showLabel =
                      activeChartSeries.length <= 14 ||
                      index === 0 ||
                      index === activeChartSeries.length - 1 ||
                      index % Math.ceil(activeChartSeries.length / 8) === 0;

                    return (
                      <div
                        key={point.key}
                        onMouseEnter={() => setHoveredBarKey(point.key)}
                        onMouseLeave={() => setHoveredBarKey(null)}
                        style={{
                          flex: 1,
                          minWidth: activeChartSeries.length > 20 ? '8px' : '18px',
                          height: '100%',
                          display: 'flex',
                          flexDirection: 'column',
                          justifyContent: 'flex-end',
                          alignItems: 'center',
                          position: 'relative',
                          cursor: 'pointer',
                        }}
                      >
                        <div
                          style={{
                            width: activeChartSeries.length > 16 ? '82%' : '70%',
                            maxWidth: '34px',
                            height: `${heightPct}%`,
                            borderRadius: '6px 6px 0 0',
                            background:
                              point.amount === 0
                                ? 'var(--grid-line)'
                                : isHovered
                                ? 'linear-gradient(180deg, #60a5fa 0%, #2563eb 100%)'
                                : 'linear-gradient(180deg, #3b82f6 0%, #60a5fa 100%)',
                            boxShadow: isHovered && point.amount > 0 ? '0 0 14px rgba(59, 130, 246, 0.45)' : 'none',
                            transition: 'all 0.2s ease',
                          }}
                        />
                        <span
                          style={{
                            position: 'absolute',
                            bottom: '-22px',
                            fontSize: '0.675rem',
                            color: isHovered ? 'var(--accent-blue)' : 'var(--text-dim)',
                            fontWeight: isHovered ? 700 : 500,
                            whiteSpace: 'nowrap',
                            opacity: showLabel || isHovered ? 1 : 0,
                          }}
                        >
                          {point.label}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Right: Cost Structure Donut Chart + Breakdown */}
        <div className="glass-panel" style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <div
                style={{
                  width: '30px',
                  height: '30px',
                  borderRadius: '8px',
                  background: 'rgba(139, 92, 246, 0.14)',
                  color: 'var(--accent-purple)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <PieChart size={17} />
              </div>
              <h3 style={{ fontSize: '1.0625rem', fontWeight: 700, margin: 0, color: 'var(--text-main)' }}>
                Cơ cấu danh mục chi phí ({selectedYear})
              </h3>
            </div>
          </div>

          {isLoading ? (
            <Skeleton height="240px" borderRadius="12px" />
          ) : costByType.length === 0 ? (
            <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-dim)', fontSize: '0.875rem' }}>
              Chưa có dữ liệu chi phí trong năm {selectedYear}
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem', flex: 1, justifyContent: 'center' }}>
              {/* Donut SVG + Center KPI */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '1.75rem', flexWrap: 'wrap' }}>
                <div style={{ position: 'relative', width: '150px', height: '150px', flexShrink: 0 }}>
                  <svg viewBox="0 0 140 140" style={{ width: '100%', height: '100%', transform: 'rotate(-90deg)' }}>
                    <circle
                      cx="70"
                      cy="70"
                      r="56"
                      fill="transparent"
                      stroke="var(--grid-line)"
                      strokeWidth="16"
                    />
                    {donutSegments.map((seg) => {
                      const isActive = hoveredDonutType === seg.type;
                      return (
                        <circle
                          key={seg.type}
                          cx="70"
                          cy="70"
                          r="56"
                          fill="transparent"
                          stroke={seg.color}
                          strokeWidth={isActive ? 20 : 16}
                          strokeDasharray={seg.dashArray}
                          strokeDashoffset={seg.dashOffset}
                          style={{ cursor: 'pointer', transition: 'stroke-width 0.2s ease, opacity 0.2s ease', opacity: hoveredDonutType && !isActive ? 0.45 : 1 }}
                          onMouseEnter={() => setHoveredDonutType(seg.type)}
                          onMouseLeave={() => setHoveredDonutType(null)}
                        />
                      );
                    })}
                  </svg>
                  <div
                    style={{
                      position: 'absolute',
                      inset: 0,
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      textAlign: 'center',
                      pointerEvents: 'none',
                    }}
                  >
                    <span style={{ fontSize: '0.6875rem', color: 'var(--text-dim)', fontWeight: 600 }}>
                      {hoveredDonutType
                        ? COST_TYPE_META[hoveredDonutType]?.label || hoveredDonutType
                        : 'Tổng chi năm'}
                    </span>
                    <span className="mono" style={{ fontSize: '0.9375rem', fontWeight: 800, color: 'var(--text-main)' }}>
                      {hoveredDonutType
                        ? `${formatShortMoney(
                            Number(costByType.find((c) => c.type === hoveredDonutType)?.amount || 0)
                          )} ₫`
                        : `${formatShortMoney(donutTotal)} ₫`}
                    </span>
                  </div>
                </div>

                {/* Legend with progress bars */}
                <div style={{ flex: 1, minWidth: '210px', display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                  {costByType.map((item) => {
                    const isActive = hoveredDonutType === item.type;
                    return (
                      <div
                        key={item.type}
                        onMouseEnter={() => setHoveredDonutType(item.type)}
                        onMouseLeave={() => setHoveredDonutType(null)}
                        style={{
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '0.25rem',
                          padding: '0.35rem 0.5rem',
                          borderRadius: '8px',
                          background: isActive ? 'var(--bg-pill)' : 'transparent',
                          cursor: 'pointer',
                          transition: 'background 0.15s ease',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '0.8125rem' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                            <span style={{ width: '9px', height: '9px', borderRadius: '50%', background: item.color, flexShrink: 0 }} />
                            <span style={{ color: 'var(--text-main)', fontWeight: 600 }}>{item.typeLabel}</span>
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                            <span className="mono" style={{ fontWeight: 700, fontSize: '0.8rem', color: 'var(--text-main)' }}>
                              {Number(item.amount).toLocaleString('vi-VN')} ₫
                            </span>
                            <span className="badge badge-neutral" style={{ minWidth: '46px', justifyContent: 'center', fontSize: '0.6875rem' }}>
                              {item.percentage}%
                            </span>
                          </div>
                        </div>
                        <div style={{ height: '4px', width: '100%', borderRadius: '99px', background: 'var(--bg-pill)', overflow: 'hidden' }}>
                          <div style={{ width: `${item.percentage}%`, height: '100%', background: item.color, borderRadius: '99px' }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Vehicle Type Distribution Donut + Summary Table (Full Width) */}
      <div className="glass-panel" style={{ padding: '1.5rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1.25rem', flexWrap: 'wrap', gap: '0.5rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <div
              style={{
                width: '30px',
                height: '30px',
                borderRadius: '8px',
                background: 'rgba(59, 130, 246, 0.14)',
                color: 'var(--accent-blue)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Car size={17} />
            </div>
            <h3 style={{ fontSize: '1.0625rem', fontWeight: 700, margin: 0, color: 'var(--text-main)' }}>
              Chi phí &amp; Phân bổ theo loại xe ({selectedYear})
            </h3>
          </div>
          <Link to="/vehicles" style={{ fontSize: '0.8125rem', color: 'var(--accent-blue)', textDecoration: 'none', fontWeight: 600 }}>
            Danh sách đội xe &rarr;
          </Link>
        </div>

        {isLoading ? (
          <Skeleton height="220px" borderRadius="12px" />
        ) : vehicleTypeBreakdown.length === 0 ? (
          <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-dim)', fontSize: '0.875rem' }}>
            Chưa có dữ liệu phương tiện và chi phí trong năm {selectedYear}.
          </div>
        ) : (
          <div className="vehicle-type-split">
            {/* Left: Large Thick Donut Chart + Horizontal Legend */}
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '1rem' }}>
              <div style={{ position: 'relative', width: '196px', height: '196px' }}>
                <svg viewBox="0 0 180 180" style={{ width: '100%', height: '100%', transform: 'rotate(-90deg)' }}>
                  <circle
                    cx="90"
                    cy="90"
                    r="64"
                    fill="transparent"
                    stroke="var(--grid-line)"
                    strokeWidth="28"
                  />
                  {vehicleTypeDonutSegments.map((seg) => {
                    const isActive = hoveredVehicleType === seg.type;
                    return (
                      <circle
                        key={seg.type}
                        cx="90"
                        cy="90"
                        r="64"
                        fill="transparent"
                        stroke={seg.color}
                        strokeWidth={isActive ? 34 : 28}
                        strokeDasharray={seg.dashArray}
                        strokeDashoffset={seg.dashOffset}
                        style={{
                          cursor: 'pointer',
                          transition: 'stroke-width 0.2s ease, opacity 0.2s ease',
                          opacity: hoveredVehicleType && !isActive ? 0.45 : 1,
                        }}
                        onMouseEnter={() => setHoveredVehicleType(seg.type)}
                        onMouseLeave={() => setHoveredVehicleType(null)}
                      />
                    );
                  })}
                </svg>
                <div
                  style={{
                    position: 'absolute',
                    inset: 0,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    textAlign: 'center',
                    pointerEvents: 'none',
                  }}
                >
                  <span style={{ fontSize: '0.7rem', color: 'var(--text-dim)', fontWeight: 600 }}>
                    {hoveredVehicleType
                      ? VEHICLE_TYPE_META[hoveredVehicleType as VehicleType]?.label || hoveredVehicleType
                      : `${vehicleTypeTotals.vehicleCount} xe`}
                  </span>
                  <span className="mono" style={{ fontSize: '0.95rem', fontWeight: 800, color: 'var(--text-main)' }}>
                    {hoveredVehicleType
                      ? `${formatShortMoney(
                          vehicleTypeBreakdown.find((x) => x.type === hoveredVehicleType)?.amount || 0
                        )} ₫`
                      : `${formatShortMoney(vehicleTypeTotals.amount)} ₫`}
                  </span>
                </div>
              </div>

              {/* Centered legend pills */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.85rem', flexWrap: 'wrap' }}>
                {vehicleTypeBreakdown.map((item) => (
                  <div
                    key={item.type}
                    onMouseEnter={() => setHoveredVehicleType(item.type)}
                    onMouseLeave={() => setHoveredVehicleType(null)}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.4rem',
                      fontSize: '0.8125rem',
                      color: hoveredVehicleType === item.type ? 'var(--text-main)' : 'var(--text-muted)',
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    <span style={{ width: '10px', height: '10px', borderRadius: '3px', background: item.color }} />
                    <span>{item.label}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Right: Clean Summary Table */}
            <div className="data-table-container">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Loại xe</th>
                    <th style={{ textAlign: 'center' }}>Số xe</th>
                    <th style={{ textAlign: 'center' }}>Số phiếu</th>
                    <th style={{ textAlign: 'right' }}>Chi phí</th>
                  </tr>
                </thead>
                <tbody>
                  {vehicleTypeBreakdown.map((item) => (
                    <tr
                      key={item.type}
                      onMouseEnter={() => setHoveredVehicleType(item.type)}
                      onMouseLeave={() => setHoveredVehicleType(null)}
                      style={{
                        background: hoveredVehicleType === item.type ? 'var(--bg-table-hover)' : 'transparent',
                        cursor: 'pointer',
                      }}
                    >
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: 600 }}>
                          <span style={{ width: '10px', height: '10px', borderRadius: '3px', background: item.color, flexShrink: 0 }} />
                          <span>{item.label}</span>
                        </div>
                      </td>
                      <td className="mono" style={{ textAlign: 'center', fontWeight: 600 }}>
                        {item.vehicleCount}
                      </td>
                      <td className="mono" style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
                        {item.receiptCount}
                      </td>
                      <td className="mono" style={{ textAlign: 'right', fontWeight: 800, color: 'var(--accent-emerald)' }}>
                        {item.amount.toLocaleString('vi-VN')} ₫
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td>Tổng</td>
                    <td className="mono" style={{ textAlign: 'center' }}>{vehicleTypeTotals.vehicleCount}</td>
                    <td className="mono" style={{ textAlign: 'center' }}>{vehicleTypeTotals.receiptCount}</td>
                    <td className="mono" style={{ textAlign: 'right', color: 'var(--accent-emerald)' }}>
                      {vehicleTypeTotals.amount.toLocaleString('vi-VN')} ₫
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Asymmetric Bottom Section: Recent Trips (left ~65%) + Maintenance Reminders (right ~35%) */}
      <div className="dashboard-bottom-split">
        {/* Left: Recent Trips & Dispatch (5) */}
        <div className="glass-panel" style={{ padding: '1.5rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1rem', gap: '0.75rem', flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <FileText size={19} color="var(--accent-blue)" />
              <h3 style={{ fontSize: '1.0625rem', fontWeight: 700, margin: 0 }}>
                Chuyến xe &amp; Điều phối gần đây ({recentTrips.length})
              </h3>
            </div>
            <Link
              to="/trips"
              className="btn btn-secondary btn-sm"
              style={{ textDecoration: 'none', borderRadius: '9999px' }}
            >
              Xem tất cả &rarr;
            </Link>
          </div>

          {isLoading ? (
            <TableSkeleton rows={5} columns={6} />
          ) : recentTrips.length === 0 ? (
            <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-dim)', fontSize: '0.875rem' }}>
              Chưa có chuyến xe nào được ghi nhận trong hệ thống.
            </div>
          ) : (
            <div className="data-table-container">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Mã chuyến</th>
                    <th>Tài xế</th>
                    <th>Xe vận hành</th>
                    <th>Thời gian</th>
                    <th>Quãng đường</th>
                    <th>Trạng thái</th>
                  </tr>
                </thead>
                <tbody>
                  {recentTrips.map((trip) => {
                    const startFmt = formatTripTime(trip.startedAt);
                    const endFmt = formatTripTime(trip.endedAt);
                    const tripCode = `CH-${String(trip.id).padStart(4, '0')}`;
                    return (
                      <tr key={`${trip.vehicleId}-${trip.id}`} onClick={() => navigate('/trips')} style={{ cursor: 'pointer' }}>
                        <td className="mono" style={{ fontWeight: 700, color: 'var(--accent-blue)', whiteSpace: 'nowrap' }}>
                          {tripCode}
                        </td>
                        <td>
                          <div style={{ fontWeight: 600, color: 'var(--text-main)' }}>
                            {trip.driverName || 'Chưa rõ'}
                          </div>
                          {trip.driverPhone && (
                            <div className="mono" style={{ fontSize: '0.75rem', color: 'var(--text-dim)' }}>
                              {trip.driverPhone}
                            </div>
                          )}
                        </td>
                        <td>
                          <div className="mono" style={{ fontWeight: 700, color: 'var(--text-main)' }}>
                            {trip.vehiclePlate}
                          </div>
                          <div style={{ fontSize: '0.75rem', color: 'var(--text-dim)' }}>
                            {trip.brandModel}
                          </div>
                        </td>
                        <td style={{ fontSize: '0.78rem', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                          <div style={{ fontWeight: 600, color: 'var(--text-main)' }}>
                            {startFmt.time} {startFmt.date}
                          </div>
                          <div style={{ color: 'var(--text-dim)' }}>
                            {trip.endedAt ? `→ ${endFmt.time} ${endFmt.date}` : 'Đang di chuyển...'}
                          </div>
                        </td>
                        <td>
                          <div className="mono" style={{ fontWeight: 800, color: 'var(--accent-emerald)' }}>
                            {trip.distanceKm !== undefined && trip.distanceKm !== null
                              ? `+${trip.distanceKm.toLocaleString('vi-VN')} km`
                              : 'Đang đo'}
                          </div>
                          <div className="mono" style={{ fontSize: '0.72rem', color: 'var(--text-dim)' }}>
                            Odo: {trip.startOdometer?.toLocaleString('vi-VN')}
                            {trip.endOdometer ? ` → ${trip.endOdometer.toLocaleString('vi-VN')}` : ''}
                          </div>
                        </td>
                        <td>
                          {trip.status === 'IN_PROGRESS' ? (
                            <span className="badge badge-info">Đang chạy</span>
                          ) : trip.status === 'COMPLETED' ? (
                            <span className="badge badge-success">Đã trả xe</span>
                          ) : (
                            <span className="badge badge-danger">Đã hủy</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Right: Maintenance Reminders */}
        <div className="glass-panel" style={{ padding: '1.5rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1rem', gap: '0.5rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Wrench size={18} color="var(--accent-amber)" />
              <h3 style={{ fontSize: '1.0625rem', fontWeight: 700, margin: 0 }}>
                Lịch nhắc bảo dưỡng
              </h3>
            </div>
            <Link
              to="/maintenance"
              className="btn btn-secondary btn-sm"
              style={{ textDecoration: 'none', borderRadius: '9999px' }}
            >
              Chi tiết
            </Link>
          </div>

          {isLoading ? (
            <Skeleton height="140px" borderRadius="10px" />
          ) : maintenanceReminders.length === 0 ? (
            <div
              style={{
                padding: '1.5rem 1rem',
                borderRadius: '12px',
                background: 'var(--bg-table-th)',
                border: '1px dashed var(--border-color)',
                textAlign: 'center',
                color: 'var(--text-muted)',
                fontSize: '0.875rem',
                fontWeight: 500,
              }}
            >
              Không có lịch nhắc bảo dưỡng cần xử lý 🎉
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.625rem' }}>
              {maintenanceReminders.slice(0, 5).map(({ vehicle: v, sinceMaint }) => {
                const isInMaintenance = v.status === 'MAINTENANCE';
                const isDue = isMaintenanceDue(v);
                const isDueSoon = !isInMaintenance && isMaintenanceDueSoon(v);
                const attentionColor = isDue
                  ? 'var(--accent-rose)'
                  : isDueSoon || isInMaintenance
                  ? 'var(--accent-amber)'
                  : 'var(--accent-blue)';
                return (
                  <div
                    key={v.id}
                    onClick={() => navigate('/maintenance')}
                    style={{
                      padding: '0.75rem 0.875rem',
                      borderRadius: '10px',
                      border: isDue
                        ? '1px solid rgba(244, 63, 94, 0.35)'
                        : isDueSoon || isInMaintenance
                        ? '1px solid rgba(245, 158, 11, 0.35)'
                        : '1px solid var(--border-color)',
                      background: isDue
                        ? 'rgba(244, 63, 94, 0.06)'
                        : isDueSoon || isInMaintenance
                        ? 'rgba(245, 158, 11, 0.06)'
                        : 'var(--bg-table-th)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '0.75rem',
                      cursor: 'pointer',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.625rem', minWidth: 0 }}>
                      <AlertTriangle
                        size={16}
                        color={attentionColor}
                        style={{ flexShrink: 0 }}
                      />
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: '0.8125rem', fontWeight: 700, color: 'var(--text-main)' }}>
                          <span className="mono">{v.licensePlate}</span> • {v.brand} {v.model}
                        </div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-dim)' }}>
                          Đã chạy {sinceMaint.toLocaleString('vi-VN')} / {MAINTENANCE_INTERVAL_KM.toLocaleString('vi-VN')} km
                        </div>
                      </div>
                    </div>
                    <span className={`badge ${isInMaintenance ? 'badge-warning' : isDue ? 'badge-danger' : isDueSoon ? 'badge-warning' : 'badge-info'}`}>
                      {isInMaintenance ? 'Đang bảo dưỡng' : isDue ? 'Đến hạn' : isDueSoon ? 'Sắp đến hạn' : 'Theo dõi'}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Preserved Row: Top 5 High-Cost Vehicles + Recent Costs in Period */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(380px, 1fr))', gap: '1.5rem' }}>
        {/* Left: Top 5 High-Cost Vehicles */}
        <div className="glass-panel" style={{ padding: '1.5rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Award size={20} color="var(--accent-amber)" />
              <h3 style={{ fontSize: '1.0625rem', fontWeight: 700, margin: 0 }}>
                Top 5 xe chi phí cao nhất ({selectedYear})
              </h3>
            </div>
            <Link to="/vehicles" style={{ fontSize: '0.8125rem', color: 'var(--accent-blue)', textDecoration: 'none', fontWeight: 600 }}>
              Xem đội xe &rarr;
            </Link>
          </div>

          {isLoading ? (
            <TableSkeleton rows={5} columns={5} />
          ) : topVehicles.length === 0 ? (
            <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-dim)', fontSize: '0.875rem' }}>
              Chưa có số liệu phát sinh chi phí theo từng đầu xe.
            </div>
          ) : (
            <div className="data-table-container">
              <table className="data-table">
                <thead>
                  <tr>
                    <th style={{ width: '54px' }}>Hạng</th>
                    <th>Biển số</th>
                    <th>Dòng xe</th>
                    <th>Tài xế</th>
                    <th style={{ textAlign: 'right' }}>Tổng chi (VNĐ)</th>
                  </tr>
                </thead>
                <tbody>
                  {topVehicles.map((tv) => (
                    <tr key={tv.vehicleId} onClick={() => navigate('/vehicles')} style={{ cursor: 'pointer' }}>
                      <td>
                        <span
                          style={{
                            width: '24px',
                            height: '24px',
                            borderRadius: '6px',
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontWeight: 800,
                            fontSize: '0.75rem',
                            background: tv.rank === 1 ? 'rgba(245, 158, 11, 0.18)' : 'var(--bg-pill)',
                            color: tv.rank === 1 ? 'var(--accent-amber)' : 'var(--text-dim)',
                            border: tv.rank === 1 ? '1px solid rgba(245, 158, 11, 0.4)' : '1px solid var(--border-color)',
                          }}
                        >
                          {tv.rank}
                        </span>
                      </td>
                      <td className="mono" style={{ fontWeight: 700, color: 'var(--accent-blue)' }}>
                        {tv.licensePlate}
                      </td>
                      <td>
                        <div style={{ fontWeight: 600, color: 'var(--text-main)' }}>{tv.brandModel}</div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-dim)' }}>{tv.costCount} phiếu chi</div>
                      </td>
                      <td style={{ color: 'var(--text-muted)' }}>{tv.driverName}</td>
                      <td
                        className="mono"
                        style={{
                          textAlign: 'right',
                          fontWeight: 800,
                          color: tv.rank === 1 ? 'var(--accent-rose)' : 'var(--text-main)',
                        }}
                      >
                        {Number(tv.totalCost).toLocaleString('vi-VN')} ₫
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Right: Recent Costs in Period */}
        <div className="glass-panel" style={{ padding: '1.5rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Receipt size={19} color="var(--accent-emerald)" />
              <h3 style={{ fontSize: '1.0625rem', fontWeight: 700, margin: 0 }}>
                Phiếu chi gần đây ({periodRange.label})
              </h3>
            </div>
            <Link to="/costs" style={{ fontSize: '0.8125rem', color: 'var(--accent-blue)', textDecoration: 'none', fontWeight: 600 }}>
              Tất cả &rarr;
            </Link>
          </div>

          {isPeriodLoading ? (
            <Skeleton height="160px" borderRadius="10px" />
          ) : recentPeriodCosts.length === 0 ? (
            <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-dim)', fontSize: '0.875rem' }}>
              Không có phiếu chi phát sinh trong kỳ {periodRange.label.toLowerCase()}.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.625rem' }}>
              {recentPeriodCosts.map((c) => {
                const meta = COST_TYPE_META[c.costType] || COST_TYPE_META.OTHER;
                return (
                  <div
                    key={c.id}
                    onClick={() => navigate('/costs')}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '0.75rem',
                      padding: '0.75rem 0.875rem',
                      borderRadius: '10px',
                      border: '1px solid var(--border-table-row)',
                      background: 'var(--bg-table-th)',
                      cursor: 'pointer',
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                        <span className="mono" style={{ fontSize: '0.8125rem', fontWeight: 700, color: 'var(--accent-blue)' }}>
                          {c.vehiclePlate}
                        </span>
                        <span style={{ fontSize: '0.75rem', fontWeight: 600, color: meta.color }}>
                          • {meta.label}
                        </span>
                      </div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-dim)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '300px' }}>
                        {formatDisplayDate(c.costDate)} {c.description ? `• ${c.description}` : ''}
                      </div>
                    </div>
                    <span className="mono" style={{ fontWeight: 800, fontSize: '0.875rem', color: 'var(--text-main)', flexShrink: 0 }}>
                      {Number(c.amount).toLocaleString('vi-VN')} ₫
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default DashboardPage;
