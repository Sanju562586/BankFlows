package com.bankflow.fraud.dto;

import com.bankflow.common.enums.RiskLevel;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;

public record FraudAlertResponse(
        String transactionId,
        String fromAccountId,
        String toAccountId,
        BigDecimal amount,
        double riskScore,
        RiskLevel riskLevel,
        FraudDecision decision,
        String reason,
        List<String> triggeredRuleCodes,
        Instant alertedAt
) {}