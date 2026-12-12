package com.vms.vehicle.entity;

import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.UpdateTimestamp;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;

@Entity
@Table(name = "vehicles")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class Vehicle {

    public static final int MAINTENANCE_INTERVAL_KM = 5_000;

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "license_plate", nullable = false, unique = true, length = 20)
    private String licensePlate;

    @Column(nullable = false, length = 50)
    private String brand;

    @Column(nullable = false, length = 50)
    private String model;

    @Enumerated(EnumType.STRING)
    @Column(name = "vehicle_type", nullable = false, length = 20)
    private VehicleType vehicleType;

    @Column(name = "seat_capacity", nullable = false)
    private Integer seatCapacity;

    @Column(name = "manufacture_year", nullable = false)
    private Integer manufactureYear;

    @Column(name = "current_odometer", nullable = false)
    @Builder.Default
    private Integer currentOdometer = 0;

    @Column(name = "last_maintenance_odometer", nullable = false)
    @Builder.Default
    private Integer lastMaintenanceOdometer = 0;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    @Builder.Default
    private VehicleStatus status = VehicleStatus.AVAILABLE;

    @Column(name = "assigned_driver_id")
    private Long assignedDriverId;

    @Column(name = "assigned_driver_name", length = 100)
    private String assignedDriverName;

    @Column(name = "image_url", length = 500)
    private String imageUrl;

    @CreationTimestamp
    @Column(name = "created_at", updatable = false)
    private LocalDateTime createdAt;

    @UpdateTimestamp
    @Column(name = "updated_at")
    private LocalDateTime updatedAt;

    @ElementCollection(fetch = FetchType.EAGER)
    @CollectionTable(name = "vehicle_maintenance_periods", joinColumns = @JoinColumn(name = "vehicle_id"))
    @OrderColumn(name = "period_index")
    @org.hibernate.annotations.Fetch(org.hibernate.annotations.FetchMode.SUBSELECT)
    @Builder.Default
    private List<MaintenancePeriod> maintenancePeriods = new ArrayList<>();

    public void setStatus(VehicleStatus next) {
        if (status == next) return;
        LocalDate today = LocalDate.now(ZoneId.of("Asia/Ho_Chi_Minh"));
        if (next == VehicleStatus.MAINTENANCE) {
            maintenancePeriods.add(new MaintenancePeriod(today));
        } else if (status == VehicleStatus.MAINTENANCE && !maintenancePeriods.isEmpty()) {
            maintenancePeriods.getLast().complete(today);
        }
        status = next;
    }

    public int getKmSinceLastMaintenance() {
        return currentOdometer - lastMaintenanceOdometer;
    }

    public boolean isMaintenanceDue() {
        return getKmSinceLastMaintenance() >= MAINTENANCE_INTERVAL_KM;
    }
}
