package com.vms.email.config;

import com.vms.email.controller.EmailController;
import com.vms.email.controller.NotificationController;
import com.vms.email.entity.EmailLog;
import com.vms.email.entity.EmailStatus;
import com.vms.email.service.EmailService;
import com.vms.email.service.NotificationService;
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

import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@DisplayName("EmailAuthFilter JWT & RBAC tests")
class EmailAuthFilterTest {

    private static final String SECRET = "test-email-secret-at-least-32-bytes-12345";

    private EmailService emailService;
    private NotificationService notificationService;
    private MockMvc mvc;

    private String token(String role, long id, String email) {
        return "Bearer " + Jwts.builder()
                .subject("user" + id)
                .claim("userId", id)
                .claim("role", role)
                .claim("email", email)
                .expiration(new Date(System.currentTimeMillis() + 60_000))
                .signWith(Keys.hmacShaKeyFor(SECRET.getBytes(StandardCharsets.UTF_8)))
                .compact();
    }

    @BeforeEach
    void setUp() {
        emailService = mock(EmailService.class);
        notificationService = mock(NotificationService.class);
        mvc = MockMvcBuilders.standaloneSetup(
                        new EmailController(emailService),
                        new NotificationController(notificationService))
                .addFilters(new EmailAuthFilter(SECRET))
                .build();
    }

    @Test
    void rejectsUnauthenticatedRequestsToLogsAndNotifications() throws Exception {
        mvc.perform(get("/api/v1/emails/logs")).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/v1/emails/notifications")).andExpect(status().isUnauthorized());
    }

    @Test
    void driverIsForbiddenFromEmailLogsAndManualSend() throws Exception {
        mvc.perform(get("/api/v1/emails/logs")
                        .header("Authorization", token("DRIVER", 3, "driver@vms.com")))
                .andExpect(status().isForbidden());

        mvc.perform(post("/api/v1/emails/send")
                        .header("Authorization", token("DRIVER", 3, "driver@vms.com"))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"to\":\"a@b.com\",\"subject\":\"Hi\",\"content\":\"Body\"}"))
                .andExpect(status().isForbidden());
    }

    @Test
    void driverNotificationsAreScopedToVerifiedJwtIdentity() throws Exception {
        when(notificationService.getUserNotifications(any(), any(), any())).thenReturn(List.of());

        mvc.perform(get("/api/v1/emails/notifications")
                        .param("userId", "1")
                        .param("email", "admin@vms.com")
                        .param("role", "ADMIN")
                        .header("Authorization", token("DRIVER", 3, "driver@vms.com")))
                .andExpect(status().isOk());

        verify(notificationService).getUserNotifications(eq(3L), eq("driver@vms.com"), eq("DRIVER"));
    }

    @Test
    void driverCanTriggerOperationalHighCostAlert() throws Exception {
        when(emailService.sendHighCostAlert(any())).thenReturn(
                EmailLog.builder().recipient("admin@vms.com").status(EmailStatus.MOCK_SENT).build());

        mvc.perform(post("/api/v1/emails/alerts/high-cost")
                        .header("Authorization", token("DRIVER", 3, "driver@vms.com"))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"licensePlate\":\"29A-888.88\",\"amount\":6000000}"))
                .andExpect(status().isOk());
    }

    @Test
    void adminCanAccessEmailLogs() throws Exception {
        when(emailService.getLogs(anyInt())).thenReturn(List.of());

        mvc.perform(get("/api/v1/emails/logs")
                        .header("Authorization", token("ADMIN", 1, "admin@vms.com")))
                .andExpect(status().isOk());
    }
}
