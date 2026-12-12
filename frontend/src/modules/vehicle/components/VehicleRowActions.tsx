import React from 'react';
import { ArrowRight, Edit, Eye, History, Send, Trash2, Wrench } from 'lucide-react';
import { Vehicle } from '../../../types';
import { isMaintenanceDue } from '../utils/vehicleFormat';

interface VehicleRowActionsProps {
  vehicle: Vehicle;
  isDriver: boolean;
  compact?: boolean;
  onViewDetail?: (v: Vehicle) => void;
  onAssign: (v: Vehicle) => void;
  onReturn: (v: Vehicle) => void;
  onFinishMaintenance: (v: Vehicle) => void;
  onChangeStatus: (v: Vehicle, status: import("../../../types").VehicleStatus) => void;
  onEdit: (v: Vehicle) => void;
  onDelete: (v: Vehicle) => void;
  onViewTrips: (v: Vehicle) => void;
}

export const VehicleRowActions: React.FC<VehicleRowActionsProps> = ({
  vehicle,
  isDriver,
  compact = false,
  onViewDetail,
  onAssign,
  onReturn,
  onFinishMaintenance,
  onChangeStatus,
  onEdit,
  onDelete,
  onViewTrips,
}) => (
  <>
    {vehicle.status === 'AVAILABLE' && !isDriver && !isMaintenanceDue(vehicle) && (
      <button
        onClick={() => onAssign(vehicle)}
        className="btn btn-primary btn-sm"
        style={compact ? undefined : { flex: 1 }}
        title={compact ? 'Bàn giao xe' : undefined}
      >
        {compact ? 'Bàn giao' : (
          <>
            <Send size={14} /> Bàn giao xe
          </>
        )}
      </button>
    )}

    {vehicle.status === 'IN_USE' && (
      <button
        onClick={() => onReturn(vehicle)}
        className="btn btn-primary btn-sm"
        style={
          compact
            ? { background: '#10b981' }
            : { flex: 1, background: 'linear-gradient(135deg, #10b981 0%, #06b6d4 100%)' }
        }
        title={isDriver ? 'Trả xe' : 'Thu hồi xe'}
      >
        {isDriver ? (
          compact ? 'Trả xe' : (
            <>
              <ArrowRight size={14} /> Trả xe / Bàn giao
            </>
          )
        ) : (
          compact ? 'Thu hồi' : (
            <>
              <ArrowRight size={14} /> Thu hồi xe
            </>
          )
        )}
      </button>
    )}

    {vehicle.status === 'MAINTENANCE_DUE' && !isDriver && (
      <button onClick={() => onChangeStatus(vehicle, 'MAINTENANCE')} className={compact ? 'btn btn-warning btn-sm' : 'btn btn-warning btn-sm'}>
        Đưa đi bảo dưỡng
      </button>
    )}

    {vehicle.status === 'MAINTENANCE' && !isDriver && (
      <button
        onClick={() => onFinishMaintenance(vehicle)}
        className={compact ? 'btn btn-secondary btn-sm' : 'btn btn-primary btn-sm'}
        style={
          compact
            ? { color: 'var(--accent-amber)' }
            : { flex: 1, background: 'var(--accent-amber)', color: '#000' }
        }
        title={compact ? 'Xong bảo dưỡng' : undefined}
      >
        {compact ? 'Xong BD' : (
          <>
            <Wrench size={14} /> Bảo dưỡng xong
          </>
        )}
      </button>
    )}

    {onViewDetail && (
      <button
        onClick={() => onViewDetail(vehicle)}
        className="btn btn-secondary btn-icon"
        style={compact ? undefined : { width: '32px', height: '32px' }}
        title="Xem chi tiết phương tiện & tài xế"
      >
        <Eye size={14} />
      </button>
    )}

    <button
      onClick={() => onViewTrips(vehicle)}
      className="btn btn-secondary btn-icon"
      style={compact ? undefined : { width: '32px', height: '32px' }}
      title="Nhật ký hành trình"
    >
      <History size={14} />
    </button>

    {!isDriver && (
      <button
        onClick={() => onEdit(vehicle)}
        className="btn btn-secondary btn-icon"
        style={compact ? undefined : { width: '32px', height: '32px' }}
        title="Sửa xe"
      >
        <Edit size={14} />
      </button>
    )}

    {!isDriver && vehicle.status !== 'DECOMMISSIONED' && (
      <button
        onClick={() => onDelete(vehicle)}
        className="btn btn-danger btn-icon"
        style={compact ? undefined : { width: '32px', height: '32px' }}
        title="Ngừng khai thác"
      >
        <Trash2 size={14} />
      </button>
    )}
  </>
);

export default VehicleRowActions;
