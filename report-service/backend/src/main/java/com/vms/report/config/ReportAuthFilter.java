package com.vms.report.config;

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
 * Enforces JWT authentication and ADMIN/MANAGER RBAC directly inside report-service.
 */
@Component
public class ReportAuthFilter extends OncePerRequestFilter {

    private static final Set<String> VALID_ROLES = Set.of("ADMIN", "MANAGER", "DRIVER");
    private static final Set<String> REPORT_ROLES = Set.of("ADMIN", "MANAGER");

    private final SecretKey key;

    public ReportAuthFilter(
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
        boolean isApi = path.equals("/api/reports")
                || path.startsWith("/api/reports/")
                || path.equals("/api/v1/reports")
                || path.startsWith("/api/v1/reports/");
        if (!isApi || "OPTIONS".equalsIgnoreCase(request.getMethod())) {
            chain.doFilter(request, response);
            return;
        }

        String header = request.getHeader("Authorization");
        String role;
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
            long userId = Long.parseLong(String.valueOf(claims.get("userId")));
            if (userId <= 0 || role == null || !VALID_ROLES.contains(role)) {
                throw new IllegalArgumentException("Invalid JWT claims");
            }
        } catch (Exception ex) {
            writeError(response, HttpServletResponse.SC_UNAUTHORIZED,
                    "Phiên làm việc không hợp lệ hoặc đã hết hạn.");
            return;
        }

        if (!REPORT_ROLES.contains(role)) {
            writeError(response, HttpServletResponse.SC_FORBIDDEN,
                    "Chỉ quản trị viên hoặc quản lý mới có quyền xem báo cáo tổng hợp.");
            return;
        }

        chain.doFilter(request, response);
    }

    private void writeError(HttpServletResponse response, int status, String message) throws IOException {
        response.setStatus(status);
        response.setContentType("application/json;charset=UTF-8");
        response.getWriter().write("{\"success\":false,\"message\":\"" + message + "\"}");
    }
}
