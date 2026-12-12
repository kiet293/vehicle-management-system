import React, { useCallback, useEffect, useState } from 'react';
import { Car, Search } from 'lucide-react';
import { Vehicle, User } from '../../../types';
import { useAuth } from '../../../context/AuthContext';
import { Skeleton, TableSkeleton } from '../../../components/common/Skeleton';
import { EmptyState } from '../../../components/common/EmptyState';
import { Pagination, usePagination } from '../../../components/common/Pagination';
import { useVehicleFleet } from '../hooks/useVehicleFleet';
import { useVehicleActions } from '../hooks/useVehicleActions';
import { userService } from '../../user/services/userService';
import { ErrorBanner } from '../components/ErrorBanner';
import { VehiclePageHeader } from '../components/VehiclePageHeader';
import { VehicleFilters } from '../components/VehicleFilters';
import { VehicleCardGrid } from '../components/VehicleCardGrid';
import { VehicleDataTable } from '../components/VehicleDataTable';
import { VehicleFormModal } from '../components/VehicleFormModal';
import { AssignDriverModal } from '../components/AssignDriverModal';
import { ReturnVehicleModal } from '../components/ReturnVehicleModal';
import { DeleteVehicleModal } from '../components/DeleteVehicleModal';
import { VehicleTripHistoryModal } from '../components/VehicleTripHistoryModal';
import { VehicleDetailModal } from '../components/VehicleDetailModal';

export const VehiclePage: React.FC = () => {
  const { user } = useAuth();
  const isDriver = user?.role === 'DRIVER';

  const [driversMap, setDriversMap] = useState<Record<number, User>>({});

  const {
    vehicles,
    isLoading,
    errorBanner,
    fetchVehicles,
    search,
    setSearch,
    statusFilter,
    setStatusFilter,
    brandFilter,
    setBrandFilter,
    brands,
    viewMode,
    setViewMode,
    clearFilters,
    hasActiveFilter,
    loadBrands,
  } = useVehicleFleet(isDriver ? user?.id : undefined);

  const loadDriversMap = useCallback(async () => {
    try {
      const drivers = await userService.getUsers('DRIVER');
      const map: Record<number, User> = {};
      drivers.forEach((d) => {
        map[d.id] = d;
      });
      setDriversMap(map);
    } catch {
      // Fault isolation: continue with existing map
    }
  }, []);

  useEffect(() => {
    void loadDriversMap();
  }, [loadDriversMap]);

  // Refresh both the vehicle list and the brand dropdown after any mutation
  // so a newly created / renamed / deleted brand is reflected immediately.
  const refreshAll = useCallback(() => {
    void fetchVehicles();
    void loadBrands();
    void loadDriversMap();
  }, [fetchVehicles, loadBrands, loadDriversMap]);

  const actions = useVehicleActions(refreshAll);
  const vehiclePagination = usePagination(vehicles, 10);

  useEffect(() => {
    vehiclePagination.setCurrentPage(1);
  }, [search, statusFilter, brandFilter]);

  const rowActionProps = {
    isDriver,
    driversMap,
    onViewDetail: actions.openDetailModal,
    onAssign: actions.openAssignModal,
    onReturn: actions.openReturnModal,
    onFinishMaintenance: actions.handleFinishMaintenance,
    onEdit: actions.openEditModal,
    onDelete: actions.requestDelete,
    onViewTrips: actions.openTripHistoryModal,
    onChangeStatus: actions.handleChangeStatus,
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      <ErrorBanner message={errorBanner} onRetry={refreshAll} />

      <VehiclePageHeader canAdd={!isDriver} onAdd={actions.openAddModal} />

      <VehicleFilters
        search={search}
        onSearchChange={setSearch}
        statusFilter={statusFilter}
        onStatusChange={setStatusFilter}
        brandFilter={brandFilter}
        onBrandChange={setBrandFilter}
        brands={brands}
        viewMode={viewMode}
        onViewModeChange={setViewMode}
      />

      {isLoading ? (
        viewMode === 'GRID' ? (
          <div className="responsive-card-grid">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="glass-panel" style={{ height: '320px', padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                <Skeleton height="150px" borderRadius="12px" />
                <Skeleton height="24px" width="60%" />
                <Skeleton height="16px" width="40%" />
                <Skeleton height="36px" width="100%" style={{ marginTop: 'auto' }} />
              </div>
            ))}
          </div>
        ) : (
          <TableSkeleton rows={5} columns={7} />
        )
      ) : vehicles.length === 0 ? (
        hasActiveFilter ? (
          <EmptyState
            icon={<Search size={28} />}
            title="Không tìm thấy phương tiện nào"
            description="Không tìm thấy xe nào khớp với tiêu chí tìm kiếm."
            actionText="Xóa bộ lọc"
            onAction={clearFilters}
          />
        ) : (
          <EmptyState
            icon={<Car size={28} />}
            title="Chưa có phương tiện nào trong hạm đội"
            description="Bắt đầu đăng ký phương tiện đầu tiên để quản lý lộ trình và chi phí."
            actionText={isDriver ? undefined : '+ Thêm phương tiện đầu tiên'}
            onAction={actions.openAddModal}
          />
        )
      ) : (
        <>
          {viewMode === 'GRID' ? (
            <VehicleCardGrid vehicles={vehiclePagination.paginatedItems} {...rowActionProps} />
          ) : (
            <VehicleDataTable vehicles={vehiclePagination.paginatedItems} {...rowActionProps} />
          )}
          <Pagination
            currentPage={vehiclePagination.currentPage}
            totalPages={vehiclePagination.totalPages}
            totalItems={vehiclePagination.totalItems}
            pageSize={vehiclePagination.pageSize}
            onPageChange={vehiclePagination.setCurrentPage}
            onPageSizeChange={vehiclePagination.setPageSize}
            pageSizeOptions={[6, 10, 20, 50]}
            itemLabel="phương tiện"
          />
        </>
      )}

      <VehicleFormModal
        isOpen={actions.isAddModalOpen}
        onClose={actions.closeAddModal}
        mode="CREATE"
        vehicle={null}
        onSubmit={actions.handleCreate}
        drivers={actions.availableDrivers}
        driversMap={driversMap}
      />

      {actions.selectedVehicle && (
        <VehicleFormModal
          isOpen={actions.isEditModalOpen}
          onClose={actions.closeEditModal}
          mode="EDIT"
          vehicle={actions.selectedVehicle}
          onSubmit={actions.handleUpdate}
          drivers={actions.availableDrivers}
          driversMap={driversMap}
        />
      )}

      <AssignDriverModal
        isOpen={actions.isAssignModalOpen}
        onClose={actions.closeAssignModal}
        vehicle={actions.selectedVehicle}
        drivers={actions.availableDrivers}
        driversStatus={actions.driversStatus}
        onRetryDrivers={actions.reloadDrivers}
        onAssign={actions.handleAssign}
      />

      <ReturnVehicleModal
        isOpen={actions.isReturnModalOpen}
        onClose={actions.closeReturnModal}
        vehicle={actions.selectedVehicle}
        onReturn={actions.handleReturn}
        isDriver={isDriver}
      />

      <DeleteVehicleModal
        vehicle={actions.deletingVehicle}
        onClose={actions.closeDeleteModal}
        onConfirm={actions.confirmDelete}
      />

      {actions.selectedVehicle && (
        <VehicleTripHistoryModal
          isOpen={actions.isTripHistoryOpen}
          onClose={actions.closeTripHistoryModal}
          vehicle={actions.selectedVehicle as Vehicle}
        />
      )}

      <VehicleDetailModal
        isOpen={actions.isDetailModalOpen}
        onClose={actions.closeDetailModal}
        vehicle={actions.detailVehicle}
        driver={
          actions.detailVehicle?.assignedDriverId
            ? driversMap[actions.detailVehicle.assignedDriverId]
            : null
        }
        isDriver={isDriver}
        onChangeStatus={actions.handleChangeStatus}
        onEdit={actions.openEditModal}
        onAssign={actions.openAssignModal}
        onReturn={actions.openReturnModal}
        onFinishMaintenance={actions.handleFinishMaintenance}
        onViewTrips={actions.openTripHistoryModal}
      />
    </div>
  );
};

export default VehiclePage;