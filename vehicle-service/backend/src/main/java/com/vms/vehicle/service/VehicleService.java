package com.vms.vehicle.service;

import com.vms.vehicle.dto.*;
import com.vms.vehicle.entity.TripStatus;
import com.vms.vehicle.entity.Vehicle;
import com.vms.vehicle.entity.VehicleStatus;
import com.vms.vehicle.entity.VehicleTrip;
import com.vms.vehicle.exception.BadRequestException;
import com.vms.vehicle.exception.ResourceNotFoundException;
import com.vms.vehicle.repository.VehicleRepository;
import com.vms.vehicle.repository.VehicleSpecifications;
import com.vms.vehicle.repository.VehicleTripRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.time.Year;
import java.util.List;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
@Slf4j
public class VehicleService {

    private final VehicleRepository vehicleRepository;
    private final VehicleTripRepository vehicleTripRepository;
    private final EmailClient emailClient;

    public List<VehicleDTO> getAllVehicles(VehicleStatus status, String brand, String search, Long assignedDriverId) {
        return vehicleRepository.findAll(
                        VehicleSpecifications.filterBy(status, brand, search, assignedDriverId),
                        Sort.by(Sort.Direction.DESC, "id"))
                .stream()
                .map(VehicleDTO::fromEntity)
                .collect(Collectors.toList());
    }

    public Page<VehicleDTO> getVehiclesPaged(VehicleStatus status, String brand, String search, Long assignedDriverId, int page, int size) {
        int safePage = Math.max(0, page);
        int safeSize = Math.min(100, Math.max(1, size));
        return vehicleRepository.findAll(
                        VehicleSpecifications.filterBy(status, brand, search, assignedDriverId),
                        PageRequest.of(safePage, safeSize, Sort.by(Sort.Direction.DESC, "id")))
                .map(VehicleDTO::fromEntity);
    }

    public List<String> getBrands() {
        return vehicleRepository.findDistinctBrands();
    }

    public VehicleDTO getVehicleById(Long id) {
        Vehicle vehicle = vehicleRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy phương tiện với ID: " + id));
        return VehicleDTO.fromEntity(vehicle);
    }

    private String normalizePlate(String raw) {
        if (raw == null) return "";
        String s = raw.trim().toUpperCase().replaceAll("[\\s.]+", "");
        // If format like 29A88888 -> format to 29A-888.88
        if (s.matches("^\\d{2}[A-Z]\\d{4,5}$")) {
            String prefix = s.substring(0, 3);
            String rest = s.substring(3);
            if (rest.length() == 4) {
                return prefix + "-" + rest;
            } else if (rest.length() == 5) {
                return prefix + "-" + rest.substring(0, 3) + "." + rest.substring(3);
            }
        }
        return raw.trim().toUpperCase();
    }

    @Transactional
    public VehicleDTO createVehicle(CreateVehicleRequest request) {
        String normalizedPlate = normalizePlate(request.getLicensePlate());
        if (vehicleRepository.existsByLicensePlate(normalizedPlate)) {
            throw new BadRequestException("Biển số xe này đã được đăng ký trong hệ thống");
        }
        int currentYear = Year.now().getValue();
        if (request.getManufactureYear() > currentYear) {
            throw new BadRequestException("Năm sản xuất không được vượt quá năm " + currentYear);
        }
        int initialKm = request.getInitialOdometer() != null ? request.getInitialOdometer() : 0;

        Vehicle vehicle = Vehicle.builder()
                .licensePlate(normalizedPlate)
                .brand(request.getBrand().trim())
                .model(request.getModel().trim())
                .vehicleType(request.getVehicleType())
                .seatCapacity(request.getSeatCapacity())
                .manufactureYear(request.getManufactureYear())
                .currentOdometer(initialKm)
                .lastMaintenanceOdometer(initialKm)
                .status(VehicleStatus.AVAILABLE)
                .imageUrl(request.getImageUrl())
                .build();

        Vehicle saved = vehicleRepository.save(vehicle);
        return VehicleDTO.fromEntity(saved);
    }

    @Transactional
    public VehicleDTO updateVehicle(Long id, UpdateVehicleRequest request) {
        Vehicle vehicle = vehicleRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy phương tiện với ID: " + id));

        if (request.getBrand() != null && !request.getBrand().trim().isEmpty()) {
            vehicle.setBrand(request.getBrand().trim());
        }
        if (request.getModel() != null && !request.getModel().trim().isEmpty()) {
            vehicle.setModel(request.getModel().trim());
        }
        if (request.getVehicleType() != null) {
            vehicle.setVehicleType(request.getVehicleType());
        }
        if (request.getSeatCapacity() != null) {
            vehicle.setSeatCapacity(request.getSeatCapacity());
        }
        if (request.getManufactureYear() != null) {
            int currentYear = Year.now().getValue();
            if (request.getManufactureYear() > currentYear) {
                throw new BadRequestException("Năm sản xuất không được vượt quá năm " + currentYear);
            }
            vehicle.setManufactureYear(request.getManufactureYear());
        }
        if (request.getCurrentOdometer() != null) {
            vehicle.setCurrentOdometer(request.getCurrentOdometer());
        }
        if (request.getLastMaintenanceOdometer() != null) {
            if (request.getLastMaintenanceOdometer() > vehicle.getCurrentOdometer()) {
                throw new BadRequestException("Số km bảo dưỡng gần nhất không được lớn hơn số km hiện tại của xe");
            }
            vehicle.setLastMaintenanceOdometer(request.getLastMaintenanceOdometer());
        }
        if (request.getImageUrl() != null) {
            vehicle.setImageUrl(request.getImageUrl());
        }

        Vehicle updated = vehicleRepository.save(vehicle);
        return VehicleDTO.fromEntity(updated);
    }

    @Transactional
    public VehicleDTO softDeleteVehicle(Long id) {
        Vehicle vehicle = vehicleRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy phương tiện với ID: " + id));
        cancelActiveTrip(vehicle.getId(), vehicle.getCurrentOdometer());
        vehicle.setStatus(VehicleStatus.DECOMMISSIONED);
        Vehicle updated = vehicleRepository.save(vehicle);
        return VehicleDTO.fromEntity(updated);
    }

    @Transactional
    public VehicleDTO assignDriver(Long id, AssignDriverRequest request) {
        Vehicle vehicle = vehicleRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy phương tiện với ID: " + id));

        if (vehicle.getStatus() != VehicleStatus.AVAILABLE) {
            throw new BadRequestException("Chỉ xe đang ở trạng thái SẴN SÀNG mới có thể bàn giao cho tài xế");
        }
        if (vehicle.getStatus() == VehicleStatus.MAINTENANCE_DUE || vehicle.getStatus() == VehicleStatus.MAINTENANCE || vehicle.isMaintenanceDue()) {
            throw new BadRequestException(String.format(
                    "Xe đã đến hạn bảo dưỡng sau %d km kể từ lần bảo dưỡng gần nhất; không thể bàn giao trước khi hoàn tất bảo dưỡng.",
                    vehicle.getKmSinceLastMaintenance()
            ));
        }

        vehicle.setAssignedDriverId(request.getDriverId());
        vehicle.setAssignedDriverName(request.getDriverName().trim());
        vehicle.setStatus(VehicleStatus.IN_USE);

        Vehicle updated = vehicleRepository.save(vehicle);

        // Trip log: open a new in-progress trip for this dispatch
        vehicleTripRepository.save(VehicleTrip.builder()
                .vehicleId(vehicle.getId())
                .vehiclePlate(vehicle.getLicensePlate())
                .driverId(request.getDriverId())
                .driverName(request.getDriverName().trim())
                .startOdometer(vehicle.getCurrentOdometer())
                .status(TripStatus.IN_PROGRESS)
                .startedAt(LocalDateTime.now())
                .build());

        // Async notify driver
        emailClient.sendAssignmentNotification(
                vehicle.getLicensePlate(),
                request.getDriverId(),
                request.getDriverName(),
                request.getDriverEmail()
        );

        return VehicleDTO.fromEntity(updated);
    }

    @Transactional
    public VehicleDTO returnVehicle(Long id, ReturnVehicleRequest request) {
        Vehicle vehicle = vehicleRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy phương tiện với ID: " + id));

        if (request.getNewOdometer() < vehicle.getCurrentOdometer()) {
            throw new BadRequestException(String.format(
                    "Số km cập nhật (%d km) không thể nhỏ hơn số km hiện tại (%d km). Vui lòng kiểm tra lại công-tơ-mét trên xe.",
                    request.getNewOdometer(), vehicle.getCurrentOdometer()
            ));
        }

        Long oldDriverId = vehicle.getAssignedDriverId();
        String oldDriverName = vehicle.getAssignedDriverName();

        vehicle.setCurrentOdometer(request.getNewOdometer());
        vehicle.setAssignedDriverId(null);
        vehicle.setAssignedDriverName(null);

        // Trip log: close the in-progress trip with the odometer delta and notes
        closeActiveTrip(vehicle.getId(), request.getNewOdometer(), request.getNotes());

        // Check maintenance threshold: every 5000 km
        int kmSinceLastMaintenance = vehicle.getKmSinceLastMaintenance();
        if (vehicle.isMaintenanceDue()) {
            vehicle.setStatus(VehicleStatus.MAINTENANCE_DUE);
            emailClient.sendMaintenanceAlert(vehicle.getLicensePlate(), vehicle.getCurrentOdometer(), vehicle.getLastMaintenanceOdometer());
            log.warn("Vehicle {} has reached maintenance interval ({} km since last). Set to MAINTENANCE_DUE.",
                    vehicle.getLicensePlate(), kmSinceLastMaintenance);
        } else {
            vehicle.setStatus(VehicleStatus.AVAILABLE);
        }

        Vehicle updated = vehicleRepository.save(vehicle);

        // Gửi thông báo In-App Notification:
        String notesLower = request.getNotes() != null ? request.getNotes().toLowerCase() : "";
        if (notesLower.contains("thu hồi") || notesLower.contains("revoke")) {
            // Admin thu hồi xe -> Thông báo gửi riêng cho Tài xế
            if (oldDriverId != null) {
                emailClient.sendRevocationNotification(
                        vehicle.getLicensePlate(),
                        oldDriverId,
                        oldDriverName,
                        null,
                        "Quản trị viên"
                );
            }
        } else {
            // Tài xế trả xe -> Thông báo gửi cho Quản trị viên (Admin & Manager)
            if (oldDriverId != null || (oldDriverName != null && !oldDriverName.isBlank())) {
                emailClient.sendReturnNotification(
                        vehicle.getLicensePlate(),
                        oldDriverId,
                        oldDriverName,
                        request.getNewOdometer(),
                        request.getNotes()
                );
            }
        }

        return VehicleDTO.fromEntity(updated);
    }

    /**
     * Closes the vehicle's in-progress trip, if any. Trip log is auxiliary data:
     * a failure here must not break the return workflow, so errors are logged.
     */
    private void closeActiveTrip(Long vehicleId, Integer endOdometer, String notes) {
        vehicleTripRepository.findFirstByVehicleIdAndStatusOrderByStartedAtDesc(vehicleId, TripStatus.IN_PROGRESS)
                .ifPresent(trip -> {
                    trip.setEndOdometer(endOdometer);
                    trip.setDistanceKm(endOdometer - trip.getStartOdometer());
                    trip.setEndedAt(LocalDateTime.now());
                    trip.setStatus(TripStatus.COMPLETED);
                    if (notes != null && !notes.trim().isEmpty()) {
                        trip.setNotes(notes.trim());
                    }
                    vehicleTripRepository.save(trip);
                });
    }

    private void cancelActiveTrip(Long vehicleId, Integer endOdometer) {
        vehicleTripRepository.findFirstByVehicleIdAndStatusOrderByStartedAtDesc(vehicleId, TripStatus.IN_PROGRESS)
                .ifPresent(trip -> {
                    trip.setStatus(TripStatus.CANCELLED);
                    trip.setEndedAt(LocalDateTime.now());
                    trip.setEndOdometer(endOdometer);
                    trip.setNotes("Xe bị ngừng khai thác trong khi đang chạy chuyến.");
                    vehicleTripRepository.save(trip);
                });
    }

    public List<VehicleTripDTO> getTripsByVehicle(Long vehicleId) {
        if (!vehicleRepository.existsById(vehicleId)) {
            throw new ResourceNotFoundException("Không tìm thấy phương tiện với ID: " + vehicleId);
        }
        return vehicleTripRepository.findAllByVehicleIdOrderByStartedAtDesc(vehicleId).stream()
                .map(VehicleTripDTO::fromEntity)
                .collect(Collectors.toList());
    }

    public VehicleTripDTO getCurrentTrip(Long vehicleId) {
        if (!vehicleRepository.existsById(vehicleId)) {
            throw new ResourceNotFoundException("Không tìm thấy phương tiện với ID: " + vehicleId);
        }
        return vehicleTripRepository
                .findFirstByVehicleIdAndStatusOrderByStartedAtDesc(vehicleId, TripStatus.IN_PROGRESS)
                .map(VehicleTripDTO::fromEntity)
                .orElse(null);
    }

    @Transactional
    public VehicleDTO updateStatus(Long id, VehicleStatus status) {
        Vehicle vehicle = vehicleRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy phương tiện với ID: " + id));

        // If completing maintenance, update lastMaintenanceOdometer to current odometer
        if (vehicle.getStatus() == VehicleStatus.MAINTENANCE_DUE && status != VehicleStatus.MAINTENANCE) {
            throw new BadRequestException("Xe đến hạn bảo dưỡng cần được đưa vào xưởng trước khi xác nhận hoàn tất");
        }
        if (vehicle.getStatus() == VehicleStatus.MAINTENANCE && status != VehicleStatus.AVAILABLE) {
            throw new BadRequestException("Xe đang bảo dưỡng chỉ có thể chuyển sang SẴN SÀNG khi hoàn tất");
        }
        if (vehicle.getStatus() == VehicleStatus.MAINTENANCE && status == VehicleStatus.AVAILABLE) {
            vehicle.setLastMaintenanceOdometer(vehicle.getCurrentOdometer());
        }

        vehicle.setStatus(status);
        Vehicle updated = vehicleRepository.save(vehicle);
        return VehicleDTO.fromEntity(updated);
    }
}
