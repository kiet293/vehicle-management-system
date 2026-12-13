package com.vms.report.service;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.cache.CacheManager;
import org.springframework.cache.annotation.EnableCaching;
import org.springframework.cache.concurrent.ConcurrentMapCacheManager;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.HttpMethod;
import org.springframework.http.ResponseEntity;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;
import org.springframework.web.client.RestTemplate;

import java.util.List;
import java.util.Map;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.reset;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@SpringJUnitConfig(classes = ReportServiceCacheTest.TestConfig.class)
@DisplayName("ReportService @Cacheable tests")
class ReportServiceCacheTest {

    @Configuration
    @EnableCaching
    static class TestConfig {
        @Bean
        CacheManager cacheManager() {
            return new ConcurrentMapCacheManager("summary", "monthly-trends", "cost-by-type", "top-vehicles");
        }

        @Bean
        RestTemplate restTemplate() {
            return mock(RestTemplate.class);
        }

        @Bean
        ReportService reportService(RestTemplate restTemplate) {
            return new ReportService(restTemplate);
        }
    }

    @Autowired
    private ReportService reportService;

    @Autowired
    private RestTemplate restTemplate;

    @Autowired
    private CacheManager cacheManager;

    @BeforeEach
    void setUp() {
        reset(restTemplate);
        cacheManager.getCacheNames().forEach(name -> {
            var cache = cacheManager.getCache(name);
            if (cache != null) {
                cache.clear();
            }
        });
        when(restTemplate.exchange(anyString(), eq(HttpMethod.GET), eq(null), any(ParameterizedTypeReference.class)))
                .thenReturn(ResponseEntity.ok(Map.of("data", List.of())));
    }

    @Test
    void cachesSummaryMonthlyTrendsCostByTypeAndTopVehicles() {
        // 1. summary (makes 2 RestTemplate calls on miss, 0 on hit)
        reportService.getSummary(2026, 12);
        reportService.getSummary(2026, 12);
        verify(restTemplate, times(2)).exchange(anyString(), eq(HttpMethod.GET), eq(null), any(ParameterizedTypeReference.class));

        reset(restTemplate);
        when(restTemplate.exchange(anyString(), eq(HttpMethod.GET), eq(null), any(ParameterizedTypeReference.class)))
                .thenReturn(ResponseEntity.ok(Map.of("data", Map.of())));

        // 2. monthly-trends (1 call on miss, 0 on hit)
        reportService.getMonthlyTrends(null);
        reportService.getMonthlyTrends(null);
        verify(restTemplate, times(1)).exchange(anyString(), eq(HttpMethod.GET), eq(null), any(ParameterizedTypeReference.class));

        // 3. cost-by-type (1 call on miss, 0 on hit)
        reportService.getCostByType(2026);
        reportService.getCostByType(2026);
        verify(restTemplate, times(2)).exchange(anyString(), eq(HttpMethod.GET), eq(null), any(ParameterizedTypeReference.class));

        reset(restTemplate);
        when(restTemplate.exchange(anyString(), eq(HttpMethod.GET), eq(null), any(ParameterizedTypeReference.class)))
                .thenReturn(ResponseEntity.ok(Map.of("data", List.of())));

        // 4. top-vehicles (2 calls on miss, 0 on hit)
        reportService.getTopVehicles(null, 2026);
        reportService.getTopVehicles(null, 2026);
        verify(restTemplate, times(2)).exchange(anyString(), eq(HttpMethod.GET), eq(null), any(ParameterizedTypeReference.class));
    }
}
