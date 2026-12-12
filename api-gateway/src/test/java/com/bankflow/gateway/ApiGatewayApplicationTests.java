package com.bankflow.gateway;

import com.bankflow.gateway.config.JwtProperties;
import com.bankflow.gateway.ratelimit.RateLimiterConfig;
import com.bankflow.gateway.security.JwtAuthGlobalFilter;
import com.bankflow.gateway.security.JwtUtil;
import io.jsonwebtoken.Claims;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.cloud.gateway.filter.GatewayFilterChain;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.mock.http.server.reactive.MockServerHttpRequest;
import org.springframework.mock.web.server.MockServerWebExchange;
import org.springframework.web.server.ServerWebExchange;
import reactor.core.publisher.Mono;
import reactor.test.StepVerifier;

import java.util.List;
import java.util.concurrent.atomic.AtomicReference;

import static org.assertj.core.api.Assertions.assertThat;

class ApiGatewayApplicationTests {

    private JwtUtil jwtUtil;
    private JwtAuthGlobalFilter authFilter;
    private RateLimiterConfig rateLimiterConfig;

    @BeforeEach
    void setUp() {
        JwtProperties properties = new JwtProperties(
                "test-secret-key-that-is-at-least-32-bytes-long-123456",
                3600000L,
                "bankflow-api-gateway"
        );
        this.jwtUtil = new JwtUtil(properties);
        this.authFilter = new JwtAuthGlobalFilter(jwtUtil);
        this.rateLimiterConfig = new RateLimiterConfig();
    }

    @Test
    void shouldGenerateAndParseValidJwt() {
        String token = jwtUtil.generateToken("aaravsharma", List.of("ROLE_CUSTOMER"));
        assertThat(jwtUtil.isTokenValid(token)).isTrue();

        Claims claims = jwtUtil.parseAndValidate(token);
        assertThat(jwtUtil.extractUsername(claims)).isEqualTo("aaravsharma");
        assertThat(jwtUtil.extractRoles(claims)).containsExactly("ROLE_CUSTOMER");
    }

    @Test
    void shouldReturn401WhenTokenMissingOnProtectedRoute() {
        MockServerHttpRequest request = MockServerHttpRequest.get("/payments/txn-1").build();
        MockServerWebExchange exchange = MockServerWebExchange.from(request);

        StepVerifier.create(authFilter.filter(exchange, ex -> Mono.empty()))
                .verifyComplete();

        assertThat(exchange.getResponse().getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
    }

    @Test
    void shouldForwardUserHeadersWhenTokenValid() {
        String token = jwtUtil.generateToken("aaravsharma", List.of("ROLE_CUSTOMER"));
        MockServerHttpRequest request = MockServerHttpRequest.get("/payments/txn-1")
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .build();
        MockServerWebExchange exchange = MockServerWebExchange.from(request);

        AtomicReference<ServerWebExchange> forwardedExchange = new AtomicReference<>();
        GatewayFilterChain chain = ex -> {
            forwardedExchange.set(ex);
            return Mono.empty();
        };

        StepVerifier.create(authFilter.filter(exchange, chain))
                .verifyComplete();

        assertThat(forwardedExchange.get()).isNotNull();
        HttpHeaders downstreamHeaders = forwardedExchange.get().getRequest().getHeaders();
        assertThat(downstreamHeaders.getFirst(JwtAuthGlobalFilter.HEADER_USER_ID)).isEqualTo("aaravsharma");
        assertThat(downstreamHeaders.getFirst(JwtAuthGlobalFilter.HEADER_USER_ROLES)).isEqualTo("ROLE_CUSTOMER");
    }

    @Test
    void shouldResolveRateLimitKeyByUserIdHeader() {
        MockServerHttpRequest request = MockServerHttpRequest.get("/accounts/acc-101")
                .header(JwtAuthGlobalFilter.HEADER_USER_ID, "aaravsharma")
                .build();
        MockServerWebExchange exchange = MockServerWebExchange.from(request);

        StepVerifier.create(rateLimiterConfig.userKeyResolver().resolve(exchange))
                .expectNext("user:aaravsharma")
                .verifyComplete();
    }
}