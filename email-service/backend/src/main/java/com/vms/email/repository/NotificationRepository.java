package com.vms.email.repository;

import com.vms.email.entity.Notification;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.stream.Collectors;

@Repository
@RequiredArgsConstructor
public class NotificationRepository {

    private final NotificationJpaRepository jpaRepository;

    public Notification save(Notification notification) {
        if (notification.getId() == null) {
            notification.setId(UUID.randomUUID().toString());
        }
        if (notification.getCreatedAt() == null) {
            notification.setCreatedAt(LocalDateTime.now());
        }
        return jpaRepository.save(notification);
    }

    public List<Notification> findAll() {
        return jpaRepository.findAllByOrderByCreatedAtDesc();
    }

    /**
     * Lọc thông báo phù hợp theo người dùng hiện tại
     */
    public List<Notification> findByUser(Long userId, String email, String role) {
        final String userRole = role != null ? role.toUpperCase().trim() : "DRIVER";
        final String userEmail = email != null ? email.toLowerCase().trim() : "";

        return jpaRepository.findAllByOrderByCreatedAtDesc().stream().filter(n -> {
            if ("ALL".equalsIgnoreCase(n.getTargetRole())) {
                return true;
            }
            if ("ADMIN".equals(userRole) || "MANAGER".equals(userRole)) {
                if ("ADMIN".equalsIgnoreCase(n.getTargetRole()) || "MANAGER".equalsIgnoreCase(n.getTargetRole())) {
                    return true;
                }
            }
            if (userId != null && n.getTargetUserId() != null && n.getTargetUserId().equals(userId)) {
                return true;
            }
            if (!userEmail.isEmpty() && n.getTargetUserEmail() != null
                    && n.getTargetUserEmail().toLowerCase().trim().equals(userEmail)) {
                return true;
            }
            if ("DRIVER".equals(userRole) && "DRIVER".equalsIgnoreCase(n.getTargetRole())) {
                return n.getTargetUserId() == null && n.getTargetUserEmail() == null;
            }
            return false;
        }).collect(Collectors.toList());
    }

    @Transactional
    public boolean markAsRead(String id) {
        Optional<Notification> opt = jpaRepository.findById(id);
        if (opt.isPresent()) {
            Notification n = opt.get();
            n.setRead(true);
            jpaRepository.save(n);
            return true;
        }
        return false;
    }

    @Transactional
    public int markAllAsRead(Long userId, String email, String role) {
        List<Notification> unread = findByUser(userId, email, role).stream()
                .filter(n -> !n.isRead())
                .collect(Collectors.toList());
        if (unread.isEmpty()) {
            return 0;
        }
        unread.forEach(n -> n.setRead(true));
        jpaRepository.saveAll(unread);
        return unread.size();
    }

    @Transactional
    public boolean deleteById(String id) {
        if (jpaRepository.existsById(id)) {
            jpaRepository.deleteById(id);
            return true;
        }
        return false;
    }

    @Transactional
    public int deleteAll(Long userId, String email, String role) {
        List<Notification> userList = findByUser(userId, email, role);
        if (userList.isEmpty()) {
            return 0;
        }
        jpaRepository.deleteAllInBatch(userList);
        return userList.size();
    }
}
