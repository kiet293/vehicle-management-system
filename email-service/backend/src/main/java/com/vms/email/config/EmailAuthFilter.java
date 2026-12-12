package com.vms.email.config;

import io.jsonwebtoken.Claims;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import javax.crypto.SecretKey;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.Set;

/**
 * Enforces JWT authentication and RBAC directly inside email-service so that
 * direct port access cannot bypass the API Gateway.
 */
@Component
public class EmailAuthFilter extends OncePerRequestFilter {

    private static final Set<String> VALID_ROLES = Set.of("ADMIN", "MANAGER", "DRIVER");
    private static final Set<String> MANAGER_ROLES = Set.of("ADMIN", "MANAGER");

    private final SecretKey key;

    public EmailAuthFilter(
            @Value("${jwt.secret:${JWT_SECRET:vms_super_secret_jwt_key_with_at_least_256_bits_for_hmac_sha256_production}}") String secret) {
        byte[] bytes = secret.getBytes(StandardCharsets.UTF_8);
        if (bytes.length < 32) {
            bytes = Arrays.copyOf(bytes, 32);
        }
        this.key = Keys.hmacShaKeyFor(bytes);
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        String path = request.getRequestURI();
        boolean isApi = path.equals("/api/email") || path.startsWith("/api/email/")
                || path.equals("/api/emails") || path.startsWith("/api/emails/")
                || path.equals("/api/v1/emails") || path.startsWith("/api/v1/emails/");
        if (!isApi || "OPTIONS".equalsIgnoreCase(request.getMethod())) {
            chain.doFilter(request, response);
            return;
        }

        String header = request.getHeader("Authorization");
        String role;
        long userId;
        try {
            if (header == null || !header.startsWith("Bearer ")) {
                throw new IllegalArgumentException("Missing Bearer token");
            }
            Claims claims = Jwts.parser()
                    .verifyWith(key)
                    .build()
                    .parseSignedClaims(header.substring(7))
                    .getPayload();
            role = claims.get("role", String.class);
            userId = Long.parseLong(String.valueOf(claims.get("userId")));
            if (userId <= 0 || role == null || !VALID_ROLES.contains(role)) {
                throw new IllegalArgumentException("Invalid JWT claims");
            }
            request.setAttribute("emailUserId", userId);
            request.setAttribute("emailUserRole", role);
            request.setAttribute("emailUserEmail", claims.get("email", String.class));
        } catch (Exception ex) {
            writeError(response, HttpServletResponse.SC_UNAUTHORIZED,
                    "Phiên làm việc không hợp lệ hoặc đã hết hạn.");
            return;
        }

        if (requiresManagerRole(path) && !MANAGER_ROLES.contains(role)) {
            writeError(response, HttpServletResponse.SC_FORBIDDEN,
                    "Chỉ quản trị viên hoặc quản lý mới có quyền truy cập chức năng Email này.");
            return;
        }

        chain.doFilter(request, response);
    }

    private boolean requiresManagerRole(String path) {
        // Notifications and operational alert triggers are allowed for all authenticated roles
        // (e.g., driver returning a vehicle or submitting a high-cost expense triggers an alert)
        if (path.contains("/notifications")
                || path.endsWith("/alerts/maintenance")
                || path.endsWith("/alerts/high-cost")
                || path.endsWith("/alerts/assignment")) {
            return false;
        }
        return true;
    }

    private void writeError(HttpServletResponse response, int status, String message) throws IOException {
        response.setStatus(status);
        response.setContentType("application/json;charset=UTF-8");
        response.getWriter().write("{\"success\":false,\"message\":\"" + message + "\"}");
    }
}
