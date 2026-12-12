package com.vms.email.repository;

import com.vms.email.entity.EmailLog;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Repository;

import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;

@Repository
@RequiredArgsConstructor
public class EmailLogRepository {

    private final EmailLogJpaRepository jpaRepository;

    public EmailLog save(EmailLog log) {
        if (log.getId() == null) {
            log.setId(UUID.randomUUID().toString());
        }
        if (log.getSentAt() == null) {
            log.setSentAt(LocalDateTime.now());
        }
        return jpaRepository.save(log);
    }

    public List<EmailLog> findAll() {
        return jpaRepository.findAllByOrderBySentAtDesc();
    }

    public List<EmailLog> findRecent(int limit) {
        int safeLimit = Math.max(1, limit);
        return jpaRepository.findByOrderBySentAtDesc(PageRequest.of(0, safeLimit));
    }

    public List<EmailLog> findPastDays(int days) {
        LocalDateTime cutoff = LocalDateTime.now().minusDays(days);
        return jpaRepository.findBySentAtAfterOrderBySentAtDesc(cutoff);
    }
}
