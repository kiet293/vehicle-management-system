package com.vms.report.config;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.web.client.RestTemplate;

@Configuration
public class AppConfig {

    @Bean
    public RestTemplate restTemplate() {
        SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(10000);
        factory.setReadTimeout(20000);
        RestTemplate client = new RestTemplate(factory);
        client.getInterceptors().add((request, body, execution) -> {
            var attributes = org.springframework.web.context.request.RequestContextHolder.getRequestAttributes();
            if (attributes instanceof org.springframework.web.context.request.ServletRequestAttributes servlet) {
                String authorization = servlet.getRequest().getHeader("Authorization");
                if (authorization != null) request.getHeaders().set("Authorization", authorization);
            }
            return execution.execute(request, body);
        });
        return client;
    }
}
