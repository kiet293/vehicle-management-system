package com.vms.vehicle.config;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.web.client.RestTemplate;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

@Configuration
public class AppConfig {

    @Bean
    public RestTemplate restTemplate() {
        SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(2000);
        factory.setReadTimeout(3000);
        RestTemplate client = new RestTemplate(factory);
        client.getInterceptors().add((request, body, execution) -> {
            var attributes = RequestContextHolder.getRequestAttributes();
            if (attributes instanceof ServletRequestAttributes servlet) {
                String authorization = servlet.getRequest().getHeader("Authorization");
                if (authorization != null && !authorization.isBlank()) {
                    request.getHeaders().set("Authorization", authorization);
                }
            }
            return execution.execute(request, body);
        });
        return client;
    }
}
