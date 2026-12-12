package com.vms.cost.controller;

import com.vms.cost.config.CostAuthFilter;
import com.vms.cost.dto.CostDTO;
import com.vms.cost.dto.CreateCostRequest;
import com.vms.cost.exception.GlobalExceptionHandler;
import com.vms.cost.service.CostService;
import com.vms.cost.service.OcrService;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import java.nio.charset.StandardCharsets;
import java.util.Date;
import java.util.List;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

class CostAccessTest {
    private static final String SECRET = "test-secret-at-least-32-bytes-long-12345";
    private CostService service;
    private MockMvc mvc;
    private String token(String role, long id) {
        return "Bearer " + Jwts.builder().subject("user").claim("userId", id).claim("role", role)
                .claim("fullName", "Driver").claim("email", "driver@example.com")
                .expiration(new Date(System.currentTimeMillis() + 60000))
                .signWith(Keys.hmacShaKeyFor(SECRET.getBytes(StandardCharsets.UTF_8))).compact();
    }
    @BeforeEach void setup() {
        service = mock(CostService.class);
        mvc = MockMvcBuilders.standaloneSetup(new CostController(service, mock(OcrService.class)))
                .setControllerAdvice(new GlobalExceptionHandler()).addFilters(new CostAuthFilter(SECRET)).build();
    }
    @Test void driverCannotOverrideScopeEvenWhenFilteringVehicle() throws Exception {
        when(service.getAllCosts(any(), any(), any(), any(), any(), any())).thenReturn(List.of());
        mvc.perform(get("/api/costs").param("driverId", "99").param("vehicleId", "7")
                .header("Authorization", token("DRIVER", 3))).andExpect(status().isOk());
        verify(service).getAllCosts(eq(7L), isNull(), isNull(), isNull(), eq(3L), isNull());
    }
    @Test void driverCannotReadAnotherDriversRecord() throws Exception {
        CostDTO other = new CostDTO(); other.setDriverId(4L);
        when(service.getCostById(12L)).thenReturn(other);
        mvc.perform(get("/api/costs/12").header("Authorization", token("DRIVER", 3)))
                .andExpect(status().isNotFound());
    }
    @Test void driverCannotForgeDeclarant() throws Exception {
        when(service.createCost(any())).thenReturn(new CostDTO());
        mvc.perform(post("/api/costs").header("Authorization", token("DRIVER", 3))
                .contentType("application/json").content("{\"driverId\":4,\"driverName\":\"fake\"}"))
                .andExpect(status().isCreated());
        ArgumentCaptor<CreateCostRequest> request = ArgumentCaptor.forClass(CreateCostRequest.class);
        verify(service).createCost(request.capture());
        assertEquals(3L, request.getValue().getDriverId());
        assertEquals("Driver", request.getValue().getDriverName());
    }
    @Test void missingTokenAndForgedHeadersAreRejected() throws Exception {
        mvc.perform(get("/api/costs").header("X-User-Role", "ADMIN")).andExpect(status().isUnauthorized());
    }
    @Test void adminCanFilterAnotherDriver() throws Exception {
        when(service.getAllCosts(any(), any(), any(), any(), any(), any())).thenReturn(List.of());
        mvc.perform(get("/api/costs").param("driverId", "4").header("Authorization", token("ADMIN", 1)))
                .andExpect(status().isOk());
        verify(service).getAllCosts(isNull(), isNull(), isNull(), isNull(), eq(4L), isNull());
    }
}
