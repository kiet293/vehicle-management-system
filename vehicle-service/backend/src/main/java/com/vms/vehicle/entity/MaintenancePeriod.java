package com.vms.vehicle.entity;

import jakarta.persistence.Embeddable;
import lombok.Getter;
import lombok.NoArgsConstructor;

import java.time.LocalDate;

@Embeddable
@Getter
@NoArgsConstructor
public class MaintenancePeriod {
    private LocalDate startedOn;
    private LocalDate completedOn;

    public MaintenancePeriod(LocalDate startedOn) {
        this.startedOn = startedOn;
    }

    public void complete(LocalDate day) {
        completedOn = day;
    }
}
