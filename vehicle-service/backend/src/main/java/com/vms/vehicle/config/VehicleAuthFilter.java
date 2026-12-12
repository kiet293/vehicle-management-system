package com.vms.vehicle.config;

import io.jsonwebtoken.Claims;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import javax.crypto.SecretKey;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.Set;

/**
 * Enforces JWT authentication and RBAC directly inside vehicle-service so that
 * direct port access cannot bypass the API Gateway.
 */
@Component
@ConditionalOnProperty(name = "app.auth.enabled", havingValue = "true", matchIfMissing = true)
public class VehicleAuthFilter extends OncePerRequestFilter {

    private static final Set<String> VALID_ROLES = Set.of("ADMIN", "MANAGER", "DRIVER");
    private static final Set<String> MANAGER_ROLES = Set.of("ADMIN", "MANAGER");

    private final SecretKey key;

    public VehicleAuthFilter(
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
        boolean isApi = path.equals("/api/vehicles")
                || path.startsWith("/api/vehicles/")
                || path.equals("/api/v1/vehicles")
                || path.startsWith("/api/v1/vehicles/");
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
            request.setAttribute("vehicleUserId", userId);
            request.setAttribute("vehicleUserRole", role);
            request.setAttribute("vehicleUserName", claims.get("fullName", String.class));
        } catch (Exception ex) {
            writeError(response, HttpServletResponse.SC_UNAUTHORIZED,
                    "Phiên làm việc không hợp lệ hoặc đã hết hạn.");
            return;
        }

        if (requiresManagerRole(request.getMethod(), path) && !MANAGER_ROLES.contains(role)) {
            writeError(response, HttpServletResponse.SC_FORBIDDEN,
                    "Chỉ quản trị viên hoặc quản lý đội xe mới có quyền thực hiện thao tác này.");
            return;
        }

        chain.doFilter(request, response);
    }

    private boolean requiresManagerRole(String method, String path) {
        if ("GET".equalsIgnoreCase(method)) {
            return false;
        }
        // Drivers are allowed to return their assigned vehicle
        if ("POST".equalsIgnoreCase(method) && path.endsWith("/return")) {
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
