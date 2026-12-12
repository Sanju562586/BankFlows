package com.bankflow.gateway.controller;

import com.bankflow.gateway.security.JwtUtil;
import io.jsonwebtoken.Claims;
import io.jsonwebtoken.JwtException;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import reactor.core.publisher.Mono;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/auth")
@RequiredArgsConstructor
public class AuthController {

    private final JwtUtil jwtUtil;

    public record TokenRequest(
            String username,
            String role,
            List<String> roles
    ) {
    }

    public record TokenResponse(
            String token,
            String tokenType,
            long expiresInSeconds,
            String subject,
            List<String> roles
    ) {
    }

    public record ValidateRequest(
            String token
    ) {
    }

    public record ValidateResponse(
            boolean valid,
            String subject,
            List<String> roles,
            String message
    ) {
    }

    @PostMapping("/token")
    public Mono<ResponseEntity<TokenResponse>> issueToken(@RequestBody TokenRequest request) {
        String subject = (request != null && request.username() != null && !request.username().isBlank())
                ? request.username().trim()
                : "demo-user";

        List<String> resolvedRoles = new ArrayList<>();
        if (request != null && request.roles() != null && !request.roles().isEmpty()) {
            request.roles().stream()
                    .filter(r -> r != null && !r.isBlank())
                    .map(String::trim)
                    .forEach(resolvedRoles::add);
        }
        if (request != null && request.role() != null && !request.role().isBlank()) {
            String singleRole = request.role().trim();
            if (!resolvedRoles.contains(singleRole)) {
                resolvedRoles.add(singleRole);
            }
        }
        if (resolvedRoles.isEmpty()) {
            resolvedRoles.add("ROLE_CUSTOMER");
        }

        String token = jwtUtil.generateToken(subject, resolvedRoles);

        TokenResponse response = new TokenResponse(
                token,
                "Bearer",
                jwtUtil.getExpirationSeconds(),
                subject,
                resolvedRoles
        );
        return Mono.just(ResponseEntity.ok(response));
    }

    @PostMapping("/validate")
    public Mono<ResponseEntity<ValidateResponse>> validateToken(
            @RequestHeader(value = HttpHeaders.AUTHORIZATION, required = false) String authHeader,
            @RequestBody(required = false) ValidateRequest body
    ) {
        String token = null;
        if (authHeader != null && authHeader.startsWith("Bearer ")) {
            token = authHeader.substring(7).trim();
        } else if (body != null && body.token() != null && !body.token().isBlank()) {
            token = body.token().trim();
        }

        if (token == null || token.isEmpty()) {
            return Mono.just(ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                    .body(new ValidateResponse(false, null, List.of(), "Missing JWT token")));
        }

        try {
            Claims claims = jwtUtil.parseAndValidate(token);
            String subject = jwtUtil.extractUsername(claims);
            List<String> roles = jwtUtil.extractRoles(claims);
            return Mono.just(ResponseEntity.ok(
                    new ValidateResponse(true, subject, roles, "Token is valid")
            ));
        } catch (JwtException | IllegalArgumentException ex) {
            return Mono.just(ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                    .body(new ValidateResponse(false, null, List.of(), "Invalid or expired token")));
        }
    }
}