package com.vms.vehicle.config;

import com.vms.vehicle.controller.VehicleController;
import com.vms.vehicle.dto.VehicleDTO;
import com.vms.vehicle.entity.VehicleStatus;
import com.vms.vehicle.exception.GlobalExceptionHandler;
import com.vms.vehicle.service.VehicleService;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.nio.charset.StandardCharsets;
import java.util.Date;
import java.util.List;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@DisplayName("VehicleAuthFilter JWT & RBAC tests")
class VehicleAuthFilterTest {

    private static final String SECRET = "test-vehicle-secret-at-least-32-bytes-12345";

    private VehicleService vehicleService;
    private MockMvc mvc;

    private String token(String role, long id) {
        return "Bearer " + Jwts.builder()
                .subject("user" + id)
                .claim("userId", id)
                .claim("role", role)
                .claim("fullName", "Test User")
                .expiration(new Date(System.currentTimeMillis() + 60_000))
                .signWith(Keys.hmacShaKeyFor(SECRET.getBytes(StandardCharsets.UTF_8)))
                .compact();
    }

    @BeforeEach
    void setUp() {
        vehicleService = mock(VehicleService.class);
        mvc = MockMvcBuilders.standaloneSetup(new VehicleController(vehicleService))
                .setControllerAdvice(new GlobalExceptionHandler())
                .addFilters(new VehicleAuthFilter(SECRET))
                .build();
    }

    @Test
    void rejectsDirectRequestWithoutToken() throws Exception {
        mvc.perform(get("/api/vehicles"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.success").value(false));
    }

    @Test
    void rejectsForgedRoleHeaderWithoutValidJwt() throws Exception {
        mvc.perform(get("/api/vehicles").header("X-User-Role", "ADMIN"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void driverCanReadVehiclesAndReturnAssignedVehicle() throws Exception {
        when(vehicleService.getAllVehicles(any(), any(), any(), any())).thenReturn(List.of());
        when(vehicleService.returnVehicle(eq(1L), any())).thenReturn(
                VehicleDTO.builder().id(1L).licensePlate("29A-888.88").status(VehicleStatus.AVAILABLE).build());

        mvc.perform(get("/api/vehicles").header("Authorization", token("DRIVER", 3)))
                .andExpect(status().isOk());

        mvc.perform(post("/api/vehicles/1/return")
                        .header("Authorization", token("DRIVER", 3))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"newOdometer\":16000,\"notes\":\"OK\"}"))
                .andExpect(status().isOk());
    }

    @Test
    void driverIsForbiddenFromMutatingVehiclesOrUpdatingStatusEvenWithForgedHeader() throws Exception {
        mvc.perform(post("/api/vehicles")
                        .header("Authorization", token("DRIVER", 3))
                        .header("X-User-Role", "ADMIN")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"licensePlate\":\"29A-888.88\",\"brand\":\"Toyota\",\"model\":\"Camry\",\"vehicleType\":\"SEDAN\",\"seatCapacity\":5,\"manufactureYear\":2023}"))
                .andExpect(status().isForbidden());

        mvc.perform(put("/api/vehicles/1/status")
                        .header("Authorization", token("DRIVER", 3))
                        .header("X-User-Role", "ADMIN")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"status\":\"MAINTENANCE\"}"))
                .andExpect(status().isForbidden());

        mvc.perform(delete("/api/vehicles/1")
                        .header("Authorization", token("DRIVER", 3)))
                .andExpect(status().isForbidden());
    }

    @Test
    void managerAndAdminCanUpdateStatus() throws Exception {
        when(vehicleService.updateStatus(1L, VehicleStatus.MAINTENANCE)).thenReturn(
                VehicleDTO.builder().id(1L).licensePlate("29A-888.88").status(VehicleStatus.MAINTENANCE).build());

        mvc.perform(put("/api/vehicles/1/status")
                        .header("Authorization", token("MANAGER", 2))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"status\":\"MAINTENANCE\"}"))
                .andExpect(status().isOk());
    }
}
