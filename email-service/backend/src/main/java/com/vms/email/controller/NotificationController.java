package com.vms.email.controller;

import com.vms.email.common.ApiResponse;
import com.vms.email.dto.NotificationEventRequest;
import com.vms.email.entity.Notification;
import com.vms.email.service.NotificationService;
import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequiredArgsConstructor
@RequestMapping({"/api/email/notifications", "/api/emails/notifications", "/api/v1/emails/notifications"})
public class NotificationController {

    private final NotificationService notificationService;

    private Long scopedUserId(HttpServletRequest request, Long requestedUserId) {
        return "DRIVER".equals(request.getAttribute("emailUserRole"))
                ? (Long) request.getAttribute("emailUserId")
                : requestedUserId;
    }

    private String scopedEmail(HttpServletRequest request, String requestedEmail) {
        return "DRIVER".equals(request.getAttribute("emailUserRole"))
                ? (String) request.getAttribute("emailUserEmail")
                : requestedEmail;
    }

    private String scopedRole(HttpServletRequest request, String requestedRole) {
        Object verified = request.getAttribute("emailUserRole");
        return "DRIVER".equals(verified) ? "DRIVER" : (requestedRole != null ? requestedRole : (verified != null ? verified.toString() : "DRIVER"));
    }

    /**
     * Lấy danh sách thông báo của người dùng theo ID, Email, Role
     */
    @GetMapping
    public ResponseEntity<ApiResponse<List<Notification>>> getNotifications(
            @RequestParam(required = false) Long userId,
            @RequestParam(required = false) String email,
            @RequestParam(required = false, defaultValue = "DRIVER") String role,
            HttpServletRequest request) {
        List<Notification> list = notificationService.getUserNotifications(
                scopedUserId(request, userId),
                scopedEmail(request, email),
                scopedRole(request, role));
        return ResponseEntity.ok(ApiResponse.success(list));
    }

    /**
     * Kích hoạt tạo thông báo mới từ sự kiện hệ thống (Giao xe, Thu hồi xe, Trả xe, Bảo dưỡng, v.v.)
     */
    @PostMapping("/event")
    public ResponseEntity<ApiResponse<Notification>> createEventNotification(
            @RequestBody NotificationEventRequest request) {
        Notification created = notificationService.createEventNotification(request);
        return ResponseEntity.ok(ApiResponse.success("Đã ghi nhận thông báo thành công", created));
    }

    /**
     * Đánh dấu 1 thông báo đã đọc
     */
    @PutMapping("/{id}/read")
    public ResponseEntity<ApiResponse<Boolean>> markAsRead(@PathVariable String id) {
        boolean success = notificationService.markAsRead(id);
        return ResponseEntity.ok(ApiResponse.success("Cập nhật trạng thái thông báo thành công", success));
    }

    /**
     * Đánh dấu tất cả thông báo của người dùng đã đọc
     */
    @PutMapping("/read-all")
    public ResponseEntity<ApiResponse<Map<String, Object>>> markAllAsRead(
            @RequestParam(required = false) Long userId,
            @RequestParam(required = false) String email,
            @RequestParam(required = false, defaultValue = "DRIVER") String role,
            HttpServletRequest request) {
        int count = notificationService.markAllAsRead(
                scopedUserId(request, userId),
                scopedEmail(request, email),
                scopedRole(request, role));
        return ResponseEntity.ok(ApiResponse.success("Đã đánh dấu đã đọc toàn bộ " + count + " thông báo",
                Map.of("updatedCount", count)));
    }

    /**
     * Xóa 1 thông báo
     */
    @DeleteMapping("/{id}")
    public ResponseEntity<ApiResponse<Boolean>> deleteNotification(@PathVariable String id) {
        boolean deleted = notificationService.deleteNotification(id);
        return ResponseEntity.ok(ApiResponse.success("Đã xóa thông báo thành công", deleted));
    }

    /**
     * Xóa toàn bộ thông báo của người dùng
     */
    @DeleteMapping("/clear-all")
    public ResponseEntity<ApiResponse<Map<String, Object>>> clearAll(
            @RequestParam(required = false) Long userId,
            @RequestParam(required = false) String email,
            @RequestParam(required = false, defaultValue = "DRIVER") String role,
            HttpServletRequest request) {
        int count = notificationService.deleteAll(
                scopedUserId(request, userId),
                scopedEmail(request, email),
                scopedRole(request, role));
        return ResponseEntity.ok(ApiResponse.success("Đã xóa toàn bộ " + count + " thông báo",
                Map.of("deletedCount", count)));
    }
}

