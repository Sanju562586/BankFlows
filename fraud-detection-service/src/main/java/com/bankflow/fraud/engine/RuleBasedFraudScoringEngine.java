package com.bankflow.fraud.engine;

import com.bankflow.common.enums.PaymentMode;
import com.bankflow.common.enums.RiskLevel;
import com.bankflow.fraud.dto.FraudDecision;
import com.bankflow.fraud.dto.FraudEvaluationRequest;
import com.bankflow.fraud.dto.FraudEvaluationResponse;
import com.bankflow.fraud.dto.FraudRuleSignal;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

@Component
public class RuleBasedFraudScoringEngine {

    private static final ZoneId IST_ZONE = ZoneId.of("Asia/Kolkata");

    private final double blockThreshold;
    private final double flagThreshold;
    private final BigDecimal highAmountThreshold;
    private final int maxTxnsInWindow;

    public RuleBasedFraudScoringEngine(
            @Value("${bankflow.fraud.block-threshold:0.75}") double blockThreshold,
            @Value("${bankflow.fraud.flag-threshold:0.45}") double flagThreshold,
            @Value("${bankflow.fraud.high-amount-threshold:50000.00}") BigDecimal highAmountThreshold,
            @Value("${bankflow.fraud.max-txns-in-window:3}") int maxTxnsInWindow) {
        this.blockThreshold = blockThreshold;
        this.flagThreshold = flagThreshold;
        this.highAmountThreshold = highAmountThreshold;
        this.maxTxnsInWindow = maxTxnsInWindow;
    }

    public FraudEvaluationResponse score(FraudEvaluationRequest request, int recentTxnsCount) {
        double score = 0.05;
        List<FraudRuleSignal> signals = new ArrayList<>();

        BigDecimal amount = request.amount() != null ? request.amount() : BigDecimal.ZERO;
        PaymentMode mode = request.paymentMode();

        if (amount.compareTo(highAmountThreshold.multiply(BigDecimal.valueOf(2))) >= 0) {
            double weight = 0.55;
            score += weight;
            signals.add(new FraudRuleSignal(
                    "VERY_HIGH_AMOUNT",
                    weight,
                    "Amount >= 2x high-amount threshold (" + highAmountThreshold.multiply(BigDecimal.valueOf(2)) + ")"
            ));
        } else if (amount.compareTo(highAmountThreshold) >= 0) {
            double weight = 0.35;
            score += weight;
            signals.add(new FraudRuleSignal(
                    "HIGH_AMOUNT",
                    weight,
                    "Amount >= high-amount threshold (" + highAmountThreshold + ")"
            ));
        }

        if (mode == PaymentMode.UPI && amount.compareTo(BigDecimal.valueOf(75000)) > 0) {
            double weight = 0.25;
            score += weight;
            signals.add(new FraudRuleSignal(
                    "HIGH_VALUE_UPI_TRANSFER",
                    weight,
                    "UPI transfer exceeds 75000"
            ));
        } else if (mode == PaymentMode.IMPS && amount.compareTo(BigDecimal.valueOf(200000)) > 0) {
            double weight = 0.20;
            score += weight;
            signals.add(new FraudRuleSignal(
                    "HIGH_VALUE_IMPS_TRANSFER",
                    weight,
                    "IMPS transfer exceeds 200000"
            ));
        }

        if (recentTxnsCount >= maxTxnsInWindow) {
            double weight = 0.35;
            score += weight;
            signals.add(new FraudRuleSignal(
                    "HIGH_VELOCITY",
                    weight,
                    recentTxnsCount + " transactions in active velocity window"
            ));
        } else if (recentTxnsCount >= 2) {
            double weight = 0.15;
            score += weight;
            signals.add(new FraudRuleSignal(
                    "ELEVATED_VELOCITY",
                    weight,
                    recentTxnsCount + " transactions in active velocity window"
            ));
        }

        Instant referenceTime = request.occurredAt() != null ? request.occurredAt() : Instant.now();
        LocalTime localTime = referenceTime.atZone(IST_ZONE).toLocalTime();
        boolean lateNight = localTime.isAfter(LocalTime.of(23, 0)) || localTime.isBefore(LocalTime.of(5, 0));
        if (lateNight && amount.compareTo(BigDecimal.valueOf(25000)) > 0) {
            double weight = 0.20;
            score += weight;
            signals.add(new FraudRuleSignal(
                    "LATE_NIGHT_HIGH_VALUE_TRANSFER",
                    weight,
                    "Transfer > 25000 during late-night window (23:00-05:00 IST)"
            ));
        }

        double boundedScore = Math.min(0.99, Math.max(0.01, score));
        double roundedScore = Math.round(boundedScore * 10000.0) / 10000.0;
        RiskLevel riskLevel = classifyRisk(roundedScore);
        FraudDecision decision = determineDecision(roundedScore);

        if (decision == FraudDecision.FLAG) {
            signals.add(new FraudRuleSignal(
                    "MEDIUM_RISK_BAND_FLAGGED",
                    0.0,
                    "Score falls in flag band [" + flagThreshold + ", " + blockThreshold + ")"
            ));
        }
        if (signals.isEmpty()) {
            signals.add(new FraudRuleSignal(
                    "NORMAL_TRANSACTION_PATTERN",
                    0.0,
                    "No risk rules triggered"
            ));
        }

        return new FraudEvaluationResponse(
                request.transactionId(),
                request.fromAccountId(),
                request.toAccountId(),
                amount,
                mode,
                recentTxnsCount,
                roundedScore,
                riskLevel,
                decision,
                signals,
                Instant.now()
        );
    }

    private FraudDecision determineDecision(double score) {
        if (score >= blockThreshold) {
            return FraudDecision.REJECT;
        }
        if (score >= flagThreshold) {
            return FraudDecision.FLAG;
        }
        return FraudDecision.APPROVE;
    }

    private RiskLevel classifyRisk(double score) {
        if (score >= 0.80) {
            return RiskLevel.CRITICAL;
        }
        if (score >= 0.60) {
            return RiskLevel.HIGH;
        }
        if (score >= flagThreshold) {
            return RiskLevel.MEDIUM;
        }
        return RiskLevel.LOW;
    }
}