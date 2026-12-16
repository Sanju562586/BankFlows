package com.bankflow.fraud.dto;

import com.bankflow.common.enums.PaymentMode;
import com.fasterxml.jackson.annotation.JsonAlias;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import java.math.BigDecimal;
import java.time.Instant;

public record FraudEvaluationRequest (
    String transactionId,

    @NotBlank(message = "fromAccountId is required")
    String fromAccountId,

    @NotBlank(message = "toAccountId is required")
    String toAccountId,

    @NotNull(message = "amount is required")
    @DecimalMin(value = "0.01", message = "amount must be greater than zero")
    BigDecimal amount,

    @NotNull(message = "paymentMode is required")
    PaymentMode paymentMode,

    @JsonAlias("ipAddress")
    String clientIp,
    String deviceFingerprint,
    String userAgent,
    Instant occurredAt
    ){}
