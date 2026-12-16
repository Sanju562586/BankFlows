package com.bankflow.fraud.service;

import com.bankflow.common.events.FraudAlertEvent;
import com.bankflow.common.events.TransactionApprovedEvent;
import com.bankflow.common.events.TransactionInitiatedEvent;
import com.bankflow.fraud.dto.FraudAlertResponse;
import com.bankflow.fraud.dto.FraudDecision;
import com.bankflow.fraud.dto.FraudEvaluationRequest;
import com.bankflow.fraud.dto.FraudEvaluationResponse;
import com.bankflow.fraud.dto.FraudRuleSignal;
import com.bankflow.fraud.engine.RuleBasedFraudScoringEngine;
import java.time.Instant;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Deque;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentLinkedDeque;
import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.stereotype.Service;

@Service
public class FraudDetectionService {

    private static final Logger log = LoggerFactory.getLogger(FraudDetectionService.class);
    private static final String TXN_APPROVED_TOPIC = "txn-approved";
    private static final String FRAUD_ALERTS_TOPIC = "fraud-alerts";
    private static final int MAX_HISTORY_SIZE = 100;

    private final RuleBasedFraudScoringEngine scoringEngine;
    private final KafkaTemplate<String, Object> kafkaTemplate;
    private final long velocityWindowSeconds;

    private final Map<String, Deque<Instant>> accountTxnTimestamps = new ConcurrentHashMap<>();
    private final Deque<FraudEvaluationResponse> recentEvaluations = new ConcurrentLinkedDeque<>();
    private final Deque<FraudAlertResponse> recentAlerts = new ConcurrentLinkedDeque<>();
    private final Map<String, FraudEvaluationResponse> evaluatedEventCache = Collections.synchronizedMap(
            new LinkedHashMap<>(256, 0.75f, true) {
                @Override
                protected boolean removeEldestEntry(Map.Entry<String, FraudEvaluationResponse> eldest) {
                    return size() > 500;
                }
            }
    );

    public FraudDetectionService(
            RuleBasedFraudScoringEngine scoringEngine,
            KafkaTemplate<String, Object> kafkaTemplate,
            @Value("${bankflow.fraud.velocity-window-seconds:60}") long velocityWindowSeconds) {
        this.scoringEngine = scoringEngine;
        this.kafkaTemplate = kafkaTemplate;
        this.velocityWindowSeconds = velocityWindowSeconds;
    }

    public FraudEvaluationResponse evaluateEvent(TransactionInitiatedEvent event) {
        if (event.transactionId() != null) {
            FraudEvaluationResponse cached = evaluatedEventCache.get(event.transactionId());
            if (cached != null) {
                log.info("Skipping duplicate TransactionInitiatedEvent for txnId='{}'", event.transactionId());
                return cached;
            }
        }
        FraudEvaluationRequest request = new FraudEvaluationRequest(
                event.transactionId(),
                event.fromAccountId(),
                event.toAccountId(),
                event.amount(),
                event.paymentMode(),
                event.clientIp(),
                event.deviceFingerprint(),
                event.userAgent(),
                event.occuredAt()
        );
        FraudEvaluationResponse response = evaluateAndPublish(request);
        if (event.transactionId() != null) {
            evaluatedEventCache.put(event.transactionId(), response);
        }
        return response;
    }

    public FraudEvaluationResponse evaluateAndPublish(FraudEvaluationRequest request) {
        String effectiveTxnId = (request.transactionId() != null && !request.transactionId().isBlank())
                ? request.transactionId().trim()
                : "txn-eval-" + UUID.randomUUID().toString().substring(0, 8);
        FraudEvaluationRequest normalizedRequest = new FraudEvaluationRequest(
                effectiveTxnId,
                request.fromAccountId().trim(),
                request.toAccountId().trim(),
                request.amount(),
                request.paymentMode(),
                request.clientIp(),
                request.deviceFingerprint(),
                request.userAgent(),
                request.occurredAt()
        );

        Instant eventTime = normalizedRequest.occurredAt() != null ? normalizedRequest.occurredAt() : Instant.now();
        int recentCount = recordAndCountVelocity(normalizedRequest.fromAccountId(), eventTime);
        FraudEvaluationResponse response = scoringEngine.score(normalizedRequest, recentCount);

        recordEvaluation(response);

        List<String> ruleCodes = response.signals().stream()
                .map(FraudRuleSignal::ruleCode)
                .collect(Collectors.toList());
        String summaryReason = response.signals().stream()
                .map(s -> s.ruleCode() + ": " + s.detail())
                .collect(Collectors.joining("; "));

        if (response.decision() == FraudDecision.REJECT) {
            FraudAlertResponse alertResponse = new FraudAlertResponse(
                    response.transactionId(),
                    response.fromAccountId(),
                    response.toAccountId(),
                    response.amount(),
                    response.riskScore(),
                    response.riskLevel(),
                    response.decision(),
                    summaryReason,
                    ruleCodes,
                    response.evaluatedAt()
            );
            recordAlert(alertResponse);

            FraudAlertEvent alertEvent = new FraudAlertEvent(
                    UUID.randomUUID().toString(),
                    response.transactionId(),
                    response.fromAccountId(),
                    response.toAccountId(),
                    response.amount(),
                    response.riskScore(),
                    response.riskLevel(),
                    ruleCodes,
                    summaryReason,
                    response.evaluatedAt()
            );

            log.warn("Fraud alert triggered for txnId='{}' score={} level={} decision={}",
                    alertResponse.transactionId(), alertResponse.riskScore(),
                    alertResponse.riskLevel(), alertResponse.decision());
            kafkaTemplate.send(FRAUD_ALERTS_TOPIC, alertEvent.transactionId(), alertEvent);
        } else {
            TransactionApprovedEvent approvedEvent = new TransactionApprovedEvent(
                    UUID.randomUUID().toString(),
                    response.transactionId(),
                    response.fromAccountId(),
                    response.amount(),
                    response.riskScore(),
                    response.riskLevel(),
                    "RULE_ENGINE",
                    response.evaluatedAt()
            );

            log.info("Transaction passed fraud check: txnId='{}' score={} level={} decision={}",
                    response.transactionId(), response.riskScore(),
                    response.riskLevel(), response.decision());
            kafkaTemplate.send(TXN_APPROVED_TOPIC, approvedEvent.transactionId(), approvedEvent);
        }

        return response;
    }

    public List<FraudEvaluationResponse> getRecentEvaluations() {
        return new ArrayList<>(recentEvaluations);
    }

    public List<FraudAlertResponse> getRecentAlerts() {
        return new ArrayList<>(recentAlerts);
    }

    private int recordAndCountVelocity(String accountId, Instant now) {
        if (accountId == null || accountId.isBlank()) {
            return 0;
        }
        Deque<Instant> timestamps = accountTxnTimestamps.computeIfAbsent(accountId, k -> new ArrayDeque<>());
        synchronized (timestamps) {
            Instant cutoff = now.minusSeconds(velocityWindowSeconds);
            timestamps.removeIf(t -> t.isBefore(cutoff));
            int countBeforeCurrent = timestamps.size();
            timestamps.addLast(now);
            return countBeforeCurrent;
        }
    }

    private void recordEvaluation(FraudEvaluationResponse evaluation) {
        recentEvaluations.addFirst(evaluation);
        while (recentEvaluations.size() > MAX_HISTORY_SIZE) {
            recentEvaluations.pollLast();
        }
    }

    private void recordAlert(FraudAlertResponse alert) {
        recentAlerts.addFirst(alert);
        while (recentAlerts.size() > MAX_HISTORY_SIZE) {
            recentAlerts.pollLast();
        }
    }
}