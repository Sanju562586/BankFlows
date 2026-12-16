package com.bankflow.fraud;

import com.bankflow.common.enums.PaymentMode;
import com.bankflow.common.enums.RiskLevel;
import com.bankflow.common.events.TransactionInitiatedEvent;
import com.bankflow.fraud.controller.FraudController;
import com.bankflow.fraud.dto.FraudDecision;
import com.bankflow.fraud.dto.FraudEvaluationRequest;
import com.bankflow.fraud.dto.FraudEvaluationResponse;
import com.bankflow.fraud.engine.RuleBasedFraudScoringEngine;
import com.bankflow.fraud.exception.GlobalExceptionHandler;
import com.bankflow.fraud.service.FraudDetectionService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.math.BigDecimal;
import java.time.Instant;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class FraudDetectionServiceTests {

    private RuleBasedFraudScoringEngine scoringEngine;
    private KafkaTemplate<String, Object> kafkaTemplate;
    private FraudDetectionService fraudDetectionService;
    private MockMvc mockMvc;

    @BeforeEach
    @SuppressWarnings("unchecked")
    void setUp() {
        scoringEngine = new RuleBasedFraudScoringEngine(
                0.75,
                0.45,
                new BigDecimal("50000.00"),
                3
        );
        kafkaTemplate = mock(KafkaTemplate.class);
        fraudDetectionService = new FraudDetectionService(scoringEngine, kafkaTemplate, 60);
        mockMvc = MockMvcBuilders.standaloneSetup(new FraudController(fraudDetectionService))
                .setControllerAdvice(new GlobalExceptionHandler())
                .build();
    }

    @Test
    void lowAmountDaytimeTransaction_shouldApprove() {
        FraudEvaluationRequest req = new FraudEvaluationRequest(
                "txn-low-1",
                "acc-101",
                "acc-102",
                new BigDecimal("2500.00"),
                PaymentMode.UPI,
                "127.0.0.1",
                "fp-1",
                "JUnit",
                Instant.parse("2026-12-16T07:00:00Z") // 12:30 IST
        );

        FraudEvaluationResponse res = fraudDetectionService.evaluateAndPublish(req);
        assertEquals(FraudDecision.APPROVE, res.decision());
        assertEquals(RiskLevel.LOW, res.riskLevel());
        verify(kafkaTemplate).send(eq("txn-approved"), eq("txn-low-1"), any());
    }

    @Test
    void highAmountUpiWithVelocity_shouldRejectAndEmitAlert() {
        Instant t = Instant.parse("2026-12-16T07:00:00Z");
        for (int i = 1; i <= 3; i++) {
            fraudDetectionService.evaluateAndPublish(new FraudEvaluationRequest(
                    "txn-vel-" + i,
                    "acc-vel",
                    "acc-102",
                    new BigDecimal("1000.00"),
                    PaymentMode.UPI,
                    null,
                    null,
                    null,
                    t.plusSeconds(i)
            ));
        }

        FraudEvaluationResponse fourth = fraudDetectionService.evaluateAndPublish(new FraudEvaluationRequest(
                "txn-vel-4",
                "acc-vel",
                "acc-102",
                new BigDecimal("50000.00"),
                PaymentMode.UPI,
                null,
                null,
                null,
                t.plusSeconds(4)
        ));

        assertEquals(FraudDecision.REJECT, fourth.decision());
        assertTrue(fourth.riskScore() >= 0.75);
        assertEquals(1, fraudDetectionService.getRecentAlerts().size());
        verify(kafkaTemplate).send(eq("fraud-alerts"), eq("txn-vel-4"), any());
    }

    @Test
    void duplicateKafkaEvent_shouldBeDeduplicated() {
        TransactionInitiatedEvent event = new TransactionInitiatedEvent(
                "evt-1",
                "txn-dedup-1",
                "idem-1",
                "acc-101",
                "acc-102",
                new BigDecimal("5000.00"),
                "INR",
                PaymentMode.NEFT,
                null,
                null,
                null,
                "Test",
                Instant.parse("2026-12-16T07:00:00Z")
        );

        fraudDetectionService.evaluateEvent(event);
        fraudDetectionService.evaluateEvent(event);

        verify(kafkaTemplate, times(1)).send(eq("txn-approved"), eq("txn-dedup-1"), any());
        assertEquals(1, fraudDetectionService.getRecentEvaluations().size());
    }

    @Test
    void controllerShouldValidateAndEvaluate() throws Exception {
        mockMvc.perform(post("/fraud/evaluate")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "fromAccountId": "acc-101",
                                  "toAccountId": "acc-102",
                                  "amount": 0,
                                  "paymentMode": "UPI"
                                }
                                """))
                .andExpect(status().isBadRequest());

        mockMvc.perform(post("/fraud/evaluate")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "fromAccountId": "acc-101",
                                  "toAccountId": "acc-102",
                                  "amount": 1500.00,
                                  "paymentMode": "UPI"
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.transactionId").isNotEmpty())
                .andExpect(jsonPath("$.decision").value("APPROVE"));

        mockMvc.perform(get("/fraud/evaluations"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].fromAccountId").value("acc-101"));
    }
}
