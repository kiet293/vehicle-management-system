package com.vms.email.repository;

import com.vms.email.entity.EmailLog;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

import java.time.LocalDateTime;
import java.util.List;

public interface EmailLogJpaRepository extends JpaRepository<EmailLog, String> {
    List<EmailLog> findAllByOrderBySentAtDesc();
    List<EmailLog> findByOrderBySentAtDesc(Pageable pageable);
    List<EmailLog> findBySentAtAfterOrderBySentAtDesc(LocalDateTime cutoff);
}
