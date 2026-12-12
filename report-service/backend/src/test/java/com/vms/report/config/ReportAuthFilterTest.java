package com.vms.report.config;

import com.vms.report.controller.ReportController;
import com.vms.report.dto.ReportSummaryDTO;
import com.vms.report.service.ReportService;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.nio.charset.StandardCharsets;
import java.util.Date;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@DisplayName("ReportAuthFilter JWT & RBAC tests")
class ReportAuthFilterTest {

    private static final String SECRET = "test-report-secret-at-least-32-bytes-12345";

    private ReportService reportService;
    private MockMvc mvc;

    private String token(String role, long id) {
        return "Bearer " + Jwts.builder()
                .subject("user" + id)
                .claim("userId", id)
                .claim("role", role)
                .expiration(new Date(System.currentTimeMillis() + 60_000))
                .signWith(Keys.hmacShaKeyFor(SECRET.getBytes(StandardCharsets.UTF_8)))
                .compact();
    }

    @BeforeEach
    void setUp() {
        reportService = mock(ReportService.class);
        mvc = MockMvcBuilders.standaloneSetup(new ReportController(reportService))
                .addFilters(new ReportAuthFilter(SECRET))
                .build();
    }

    @Test
    void rejectsDirectRequestWithoutToken() throws Exception {
        mvc.perform(get("/api/reports/summary"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.success").value(false));
    }

    @Test
    void rejectsDriverAccessToReports() throws Exception {
        mvc.perform(get("/api/reports/summary")
                        .header("Authorization", token("DRIVER", 3)))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.success").value(false));
    }

    @Test
    void allowsAdminAndManagerAccessToReports() throws Exception {
        when(reportService.getSummary(any(), any())).thenReturn(ReportSummaryDTO.builder().totalVehicles(5).build());

        mvc.perform(get("/api/reports/summary")
                        .header("Authorization", token("ADMIN", 1)))
                .andExpect(status().isOk());

        mvc.perform(get("/api/reports/summary")
                        .header("Authorization", token("MANAGER", 2)))
                .andExpect(status().isOk());
    }
}
