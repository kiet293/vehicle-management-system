import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { vehicleService } from '../services/vehicleService';
import { costService } from '../../cost/services/costService';
import { Vehicle, Cost } from '../../../types';
import { useToast } from '../../../context/ToastContext';
import { TableSkeleton, Skeleton } from '../../../components/common/Skeleton';
import { EmptyState } from '../../../components/common/EmptyState';
import { Pagination, usePagination } from '../../../components/common/Pagination';
import {
  Wrench,
  AlertTriangle,
  CheckCircle2,
  DollarSign,
  RotateCcw,
  Search,
  Play,
  Clock3,
  Receipt,
} from 'lucide-react';
import {
  MAINTENANCE_INTERVAL_KM,
  MAINTENANCE_WARNING_KM,
  getKmSinceLastMaintenance,
  isMaintenanceDue,
  isMaintenanceDueSoon,
} from '../utils/vehicleFormat';

export const MaintenancePage: React.FC = () => {
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [maintenanceCosts, setMaintenanceCosts] = useState<Cost[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [updatingId, setUpdatingId] = useState<number | null>(null);
  const [search, setSearch] = useState('');
  const [filterMode, setFilterMode] = useState<'ALL' | 'ATTENTION' | 'IN_MAINTENANCE'>('ALL');

  const fetchMaintenanceData = useCallback(async () => {
    setIsLoading(true);
    try {
      const [vehRes, costRes] = await Promise.allSettled([
        vehicleService.getVehicles(),
        costService.getCosts(undefined, 'MAINTENANCE'),
      ]);

      if (vehRes.status === 'fulfilled') setVehicles(vehRes.value);
      if (costRes.status === 'fulfilled') setMaintenanceCosts(costRes.value);
    } catch {
      showToast('error', 'Không thể tải dữ liệu bảo trì & bảo dưỡng');
    } finally {
      setIsLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void fetchMaintenanceData();
  }, [fetchMaintenanceData]);

  const handleToggleMaintenance = async (v: Vehicle, targetStatus: 'MAINTENANCE' | 'AVAILABLE') => {
    setUpdatingId(v.id);
    try {
      await vehicleService.updateStatus(v.id, targetStatus);
      if (targetStatus === 'MAINTENANCE') {
        showToast('success', `Đã đưa xe ${v.licensePlate} vào bảo dưỡng.`);
      } else {
        showToast('success', `Xe ${v.licensePlate} đã hoàn tất bảo dưỡng và sẵn sàng hoạt động!`);
      }
      void fetchMaintenanceData();
    } catch {
      showToast('error', `Không thể cập nhật trạng thái bảo dưỡng cho xe ${v.licensePlate}`);
    } finally {
      setUpdatingId(null);
    }
  };

  const stats = useMemo(() => {
    const activeVehicles = vehicles.filter((v) => v.status !== 'DECOMMISSIONED');
    const inMaintenance = activeVehicles.filter((v) => v.status === 'MAINTENANCE').length;
    const dueForMaintenance = activeVehicles.filter(
      (v) => v.status === 'MAINTENANCE_DUE' || (v.status !== 'MAINTENANCE' && isMaintenanceDue(v))
    ).length;
    const dueSoon = activeVehicles.filter(
      (v) => v.status !== 'MAINTENANCE' && isMaintenanceDueSoon(v)
    ).length;
    const totalCost = maintenanceCosts.reduce((sum, c) => sum + Number(c.amount || 0), 0);
    return { inMaintenance, dueForMaintenance, dueSoon, totalCost };
  }, [vehicles, maintenanceCosts]);

  const filteredVehicles = useMemo(() => {
    const q = search.trim().toLowerCase();
    return vehicles
      .filter((v) => v.status !== 'DECOMMISSIONED')
      .filter((v) => {
        const isDue = isMaintenanceDue(v);
        const isDueSoon = isMaintenanceDueSoon(v);
        if (filterMode === 'IN_MAINTENANCE' && v.status !== 'MAINTENANCE') return false;
        if (filterMode === 'ATTENTION' && !isDue && !isDueSoon && v.status !== 'MAINTENANCE' && v.status !== 'MAINTENANCE_DUE') return false;
        if (!q) return true;
        return (
          v.licensePlate.toLowerCase().includes(q) ||
          v.brand.toLowerCase().includes(q) ||
          v.model.toLowerCase().includes(q) ||
          (v.assignedDriverName || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const aScore = a.status === 'MAINTENANCE' ? 4 : a.status === 'MAINTENANCE_DUE' ? 3 : isMaintenanceDue(a) ? 2 : isMaintenanceDueSoon(a) ? 1 : 0;
        const bScore = b.status === 'MAINTENANCE' ? 4 : b.status === 'MAINTENANCE_DUE' ? 3 : isMaintenanceDue(b) ? 2 : isMaintenanceDueSoon(b) ? 1 : 0;
        if (bScore !== aScore) return bScore - aScore;
        return (b.currentOdometer - b.lastMaintenanceOdometer) - (a.currentOdometer - a.lastMaintenanceOdometer);
      });
  }, [vehicles, search, filterMode]);

  const vehicleMaintPagination = usePagination(filteredVehicles, 10);
  const maintCostPagination = usePagination(maintenanceCosts, 8);

  useEffect(() => {
    vehicleMaintPagination.setCurrentPage(1);
  }, [search, filterMode]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.35rem' }}>
      {/* KPI Cards */}
      <div className="responsive-kpi-grid">
        <div className="kpi-accent-card" style={{ '--kpi-accent': '#f59e0b' } as React.CSSProperties}>
          <div className="kpi-accent-icon" style={{ background: 'rgba(245, 158, 11, 0.14)', color: 'var(--accent-amber)' }}>
            <Wrench size={22} />
          </div>
          <div>
            <div style={{ fontSize: '1.5rem', fontWeight: 800, color: 'var(--text-main)' }}>
              {isLoading ? <Skeleton width="40px" height="28px" /> : stats.inMaintenance}
            </div>
            <div style={{ fontSize: '0.8125rem', fontWeight: 600, color: 'var(--text-muted)' }}>Xe đang bảo dưỡng</div>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-dim)' }}>Đang kiểm tra tại xưởng</div>
          </div>
        </div>

        <div className="kpi-accent-card" style={{ '--kpi-accent': '#f43f5e' } as React.CSSProperties}>
          <div className="kpi-accent-icon" style={{ background: 'rgba(244, 63, 94, 0.14)', color: 'var(--accent-rose)' }}>
            <AlertTriangle size={22} />
          </div>
          <div>
            <div style={{ fontSize: '1.5rem', fontWeight: 800, color: 'var(--text-main)' }}>
              {isLoading ? <Skeleton width="40px" height="28px" /> : stats.dueForMaintenance}
            </div>
            <div style={{ fontSize: '0.8125rem', fontWeight: 600, color: 'var(--text-muted)' }}>Xe đến hạn bảo dưỡng</div>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-dim)' }}>Định mức &ge; 5.000 km</div>
          </div>
        </div>

        <div className="kpi-accent-card" style={{ '--kpi-accent': '#f59e0b' } as React.CSSProperties}>
          <div className="kpi-accent-icon" style={{ background: 'rgba(245, 158, 11, 0.14)', color: 'var(--accent-amber)' }}>
            <Clock3 size={22} />
          </div>
          <div>
            <div style={{ fontSize: '1.5rem', fontWeight: 800, color: 'var(--text-main)' }}>
              {isLoading ? <Skeleton width="40px" height="28px" /> : stats.dueSoon}
            </div>
            <div style={{ fontSize: '0.8125rem', fontWeight: 600, color: 'var(--text-muted)' }}>Xe sắp đến hạn bảo dưỡng</div>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-dim)' }}>
              Từ {MAINTENANCE_WARNING_KM.toLocaleString('vi-VN')} đến dưới {MAINTENANCE_INTERVAL_KM.toLocaleString('vi-VN')} km
            </div>
          </div>
        </div>

        <div
          className="kpi-accent-card"
          style={{ '--kpi-accent': '#8b5cf6', cursor: 'pointer' } as React.CSSProperties}
          onClick={() => navigate('/costs')}
        >
          <div className="kpi-accent-icon" style={{ background: 'rgba(139, 92, 246, 0.14)', color: 'var(--accent-purple)' }}>
            <DollarSign size={22} />
          </div>
          <div>
            <div className="mono" style={{ fontSize: '1.35rem', fontWeight: 800, color: 'var(--text-main)' }}>
              {isLoading ? <Skeleton width="100px" height="28px" /> : `${stats.totalCost.toLocaleString('vi-VN')} ₫`}
            </div>
            <div style={{ fontSize: '0.8125rem', fontWeight: 600, color: 'var(--text-muted)' }}>Tổng chi phí bảo dưỡng</div>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-dim)' }}>{maintenanceCosts.length} phiếu sửa chữa</div>
          </div>
        </div>
      </div>

      {/* Filters */}
      <div
        className="glass-panel"
        style={{
          padding: '1rem 1.25rem',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.75rem',
          flexWrap: 'wrap',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flex: 1, flexWrap: 'wrap' }}>
          <div style={{ position: 'relative', minWidth: '220px', flex: 1, maxWidth: '320px' }}>
            <Search size={16} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-dim)' }} />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm biển số, hãng xe, tài xế..."
              className="form-input"
              style={{ paddingLeft: '2.25rem', minHeight: '38px' }}
            />
          </div>

          <div className="period-pill-bar">
            <button
              type="button"
              onClick={() => setFilterMode('ALL')}
              className={`period-pill ${filterMode === 'ALL' ? 'active' : ''}`}
            >
              Tất cả xe
            </button>
            <button
              type="button"
              onClick={() => setFilterMode('ATTENTION')}
              className={`period-pill ${filterMode === 'ATTENTION' ? 'active' : ''}`}
            >
              Sắp đến hạn / Đến hạn
            </button>
            <button
              type="button"
              onClick={() => setFilterMode('IN_MAINTENANCE')}
              className={`period-pill ${filterMode === 'IN_MAINTENANCE' ? 'active' : ''}`}
            >
              Đang tại xưởng
            </button>
          </div>
        </div>

        <button type="button" onClick={fetchMaintenanceData} className="btn btn-secondary btn-sm">
          <RotateCcw size={14} /> Làm mới
        </button>
      </div>

      {/* Vehicle Maintenance Schedule Table */}
      <div className="glass-panel" style={{ padding: '1.25rem' }}>
        {isLoading ? (
          <TableSkeleton rows={5} columns={7} />
        ) : filteredVehicles.length === 0 ? (
          <EmptyState
            icon={<Wrench size={28} />}
            title="Không có xe nào khớp điều kiện"
            description="Không tìm thấy phương tiện nào cần bảo dưỡng hoặc khớp từ khóa."
            actionText="Xem tất cả xe"
            onAction={() => {
              setFilterMode('ALL');
              setSearch('');
            }}
          />
        ) : (
          <>
          <div className="data-table-container">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Biển số &amp; Dòng xe</th>
                  <th>Odo hiện tại</th>
                  <th>Bảo dưỡng gần nhất</th>
                  <th style={{ minWidth: '210px' }}>Chu kỳ bảo dưỡng (5.000 km)</th>
                  <th>Tình trạng bảo dưỡng</th>
                  <th>Trạng thái hoạt động</th>
                  <th style={{ textAlign: 'right' }}>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {vehicleMaintPagination.paginatedItems.map((v) => {
                  const kmSince = getKmSinceLastMaintenance(v);
                  const pct = Math.min(100, Math.round((kmSince / MAINTENANCE_INTERVAL_KM) * 100));
                  const isDue = isMaintenanceDue(v);
                  const isDueSoon = isMaintenanceDueSoon(v);
                  const barColor =
                    v.status === 'MAINTENANCE' || isDue
                      ? 'var(--accent-rose)'
                      : isDueSoon
                      ? 'var(--accent-amber)'
                      : 'var(--accent-emerald)';

                  return (
                    <tr key={v.id}>
                      <td>
                        <div className="mono" style={{ fontWeight: 700, color: 'var(--accent-blue)' }}>
                          {v.licensePlate}
                        </div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-dim)' }}>
                          {v.brand} {v.model} ({v.manufactureYear})
                        </div>
                      </td>
                      <td className="mono" style={{ fontWeight: 600 }}>
                        {v.currentOdometer.toLocaleString('vi-VN')} km
                      </td>
                      <td className="mono" style={{ color: 'var(--text-muted)' }}>
                        {v.lastMaintenanceOdometer.toLocaleString('vi-VN')} km
                      </td>
                      <td>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.75rem', marginBottom: '4px' }}>
                          <span className="mono" style={{ fontWeight: 700, color: barColor }}>
                            +{kmSince.toLocaleString('vi-VN')} km
                          </span>
                          <span style={{ color: 'var(--text-dim)' }}>{pct}%</span>
                        </div>
                        <div style={{ height: '7px', borderRadius: '999px', background: 'var(--bg-pill)', overflow: 'hidden' }}>
                          <div style={{ width: `${pct}%`, height: '100%', background: barColor, borderRadius: '999px', transition: 'width 0.3s ease' }} />
                        </div>
                      </td>
                      <td>
                        {v.status === 'MAINTENANCE' ? (
                          <span className="badge badge-warning">Đang bảo dưỡng</span>
                        ) : isDue ? (
                          <span className="badge badge-danger">Đến hạn bảo dưỡng</span>
                        ) : isDueSoon ? (
                          <span className="badge badge-warning">Sắp đến hạn</span>
                        ) : (
                          <span className="badge badge-success">Đạt chuẩn</span>
                        )}
                      </td>
                      <td>
                        {v.status === 'IN_USE' ? (
                          <span className="badge badge-info">Đang chạy</span>
                        ) : v.status === 'MAINTENANCE_DUE' ? (
                          <span className="badge badge-danger">Chờ đưa đi bảo dưỡng</span>
                        ) : v.status === 'MAINTENANCE' ? (
                          <span className="badge badge-warning">Ngừng hoạt động</span>
                        ) : (
                          <span className="badge badge-success">Sẵn sàng</span>
                        )}
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        {v.status === 'MAINTENANCE' ? (
                          <button
                            type="button"
                            disabled={updatingId === v.id}
                            onClick={() => handleToggleMaintenance(v, 'AVAILABLE')}
                            className="btn btn-primary btn-sm"
                          >
                            <CheckCircle2 size={14} /> Hoàn tất bảo dưỡng
                          </button>
                        ) : v.status === 'MAINTENANCE_DUE' ? (
                          <button type="button" disabled={updatingId === v.id} onClick={() => handleToggleMaintenance(v, 'MAINTENANCE')} className="btn btn-primary btn-sm">
                            <Play size={14} /> Đưa đi bảo dưỡng
                          </button>
                        ) : v.status === 'AVAILABLE' ? (
                          <button
                            type="button"
                            disabled={updatingId === v.id}
                            onClick={() => handleToggleMaintenance(v, 'MAINTENANCE')}
                            className="btn btn-secondary btn-sm"
                          >
                            <Play size={14} /> Đưa đi bảo dưỡng
                          </button>
                        ) : (
                          <span style={{ fontSize: '0.75rem', color: 'var(--text-dim)' }}>
                            Đang chạy chuyến
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div style={{ marginTop: '1rem' }}>
            <Pagination
              currentPage={vehicleMaintPagination.currentPage}
              totalPages={vehicleMaintPagination.totalPages}
              totalItems={vehicleMaintPagination.totalItems}
              pageSize={vehicleMaintPagination.pageSize}
              onPageChange={vehicleMaintPagination.setCurrentPage}
              onPageSizeChange={vehicleMaintPagination.setPageSize}
              itemLabel="xe"
            />
          </div>
          </>
        )}
      </div>

      {/* Recent Maintenance Cost Records */}
      <div className="glass-panel" style={{ padding: '1.25rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Receipt size={18} color="var(--accent-purple)" />
            <h3 style={{ fontSize: '1rem', fontWeight: 700, margin: 0 }}>
              Lịch sử phiếu chi Bảo dưỡng &amp; Sửa chữa
            </h3>
          </div>
          <button type="button" onClick={() => navigate('/costs')} className="btn btn-secondary btn-sm">
            Quản lý tại Chi phí &rarr;
          </button>
        </div>

        {isLoading ? (
          <TableSkeleton rows={3} columns={4} />
        ) : maintenanceCosts.length === 0 ? (
          <div style={{ padding: '1.25rem', textAlign: 'center', color: 'var(--text-dim)', fontSize: '0.875rem' }}>
            Chưa có phiếu chi bảo dưỡng nào được ghi nhận.
          </div>
        ) : (
          <>
          <div className="data-table-container">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Ngày chi</th>
                  <th>Biển số</th>
                  <th>Nội dung bảo dưỡng / Nhà cung cấp</th>
                  <th style={{ textAlign: 'right' }}>Chi phí (VNĐ)</th>
                </tr>
              </thead>
              <tbody>
                {maintCostPagination.paginatedItems.map((c) => (
                  <tr key={c.id}>
                    <td className="mono" style={{ fontSize: '0.8125rem' }}>{c.costDate}</td>
                    <td className="mono" style={{ fontWeight: 700, color: 'var(--accent-blue)' }}>{c.vehiclePlate}</td>
                    <td style={{ color: 'var(--text-muted)' }}>
                      {c.merchantName ? <strong>{c.merchantName} — </strong> : null}
                      {c.description || 'Bảo dưỡng định kỳ'}
                    </td>
                    <td className="mono" style={{ textAlign: 'right', fontWeight: 700 }}>
                      {Number(c.amount).toLocaleString('vi-VN')} ₫
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div style={{ marginTop: '1rem' }}>
            <Pagination
              currentPage={maintCostPagination.currentPage}
              totalPages={maintCostPagination.totalPages}
              totalItems={maintCostPagination.totalItems}
              pageSize={maintCostPagination.pageSize}
              onPageChange={maintCostPagination.setCurrentPage}
              onPageSizeChange={maintCostPagination.setPageSize}
              pageSizeOptions={[5, 8, 15, 30]}
              itemLabel="phiếu bảo dưỡng"
            />
          </div>
          </>
        )}
      </div>
    </div>
  );
};

export default MaintenancePage;
