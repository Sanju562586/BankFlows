package com.bankflow.fraud.dto;

import com.bankflow.common.enums.PaymentMode;
import com.bankflow.common.enums.RiskLevel;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;

public record FraudEvaluationResponse(
        String transactionId,
        String fromAccountId,
        String toAccountId,
        BigDecimal amount,
        PaymentMode paymentMode,
        int recentTxnsInWindow,
        double riskScore,
        RiskLevel riskLevel,
        FraudDecision decision,
        List<FraudRuleSignal> signals,
        Instant evaluatedAt
) {}
