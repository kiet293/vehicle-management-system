package com.vms.cost.config;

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
import java.util.Set;

@Component
public class CostAuthFilter extends OncePerRequestFilter {
    private final SecretKey key;
    public CostAuthFilter(@Value("${jwt.secret:${JWT_SECRET:vms_super_secret_jwt_key_with_at_least_256_bits_for_hmac_sha256_production}}") String secret) {
        byte[] bytes = secret.getBytes(StandardCharsets.UTF_8);
        if (bytes.length < 32) bytes = java.util.Arrays.copyOf(bytes, 32);
        this.key = Keys.hmacShaKeyFor(bytes);
    }
    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain) throws ServletException, IOException {
        String path = request.getRequestURI();
        boolean api = path.equals("/api/costs") || path.startsWith("/api/costs/") || path.equals("/api/v1/costs") || path.startsWith("/api/v1/costs/");
        boolean receipt = "GET".equals(request.getMethod()) && (path.startsWith("/api/costs/receipts/") || path.startsWith("/api/v1/costs/receipts/"));
        if (!api || receipt || "OPTIONS".equals(request.getMethod())) { chain.doFilter(request, response); return; }
        String header = request.getHeader("Authorization");
        try {
            if (header == null || !header.startsWith("Bearer ")) throw new IllegalArgumentException();
            Claims claims = Jwts.parser().verifyWith(key).build().parseSignedClaims(header.substring(7)).getPayload();
            String role = claims.get("role", String.class);
            long id = Long.parseLong(String.valueOf(claims.get("userId")));
            if (id <= 0 || !Set.of("DRIVER", "ADMIN", "MANAGER").contains(role)) throw new IllegalArgumentException();
            request.setAttribute("costUserId", id);
            request.setAttribute("costUserRole", role);
            request.setAttribute("costUserName", claims.get("fullName", String.class));
            request.setAttribute("costUserEmail", claims.get("email", String.class));
        } catch (Exception ex) {
            response.setStatus(HttpServletResponse.SC_UNAUTHORIZED);
            response.setContentType("application/json;charset=UTF-8");
            response.getWriter().write("{\"success\":false,\"message\":\"Phiên làm việc không hợp lệ hoặc đã hết hạn.\"}");
            return;
        }
        chain.doFilter(request, response);
    }
}
