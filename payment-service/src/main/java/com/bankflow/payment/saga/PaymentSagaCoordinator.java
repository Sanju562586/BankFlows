package com.bankflow.payment.saga;

import com.bankflow.common.enums.RiskLevel;
import com.bankflow.common.enums.TransactionStatus;
import com.bankflow.common.events.FraudAlertEvent;
import com.bankflow.common.events.TransactionApprovedEvent;
import com.bankflow.common.events.TransactionRejectedEvent;
import com.bankflow.payment.client.AccountServiceClient;
import com.bankflow.payment.domain.PaymentTransaction;
import com.bankflow.payment.messaging.BankFlowEventPublisher;
import com.bankflow.payment.repository.PaymentTransactionRepository;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.Instant;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.client.HttpStatusCodeException;

@Service
public class PaymentSagaCoordinator {

    private static final Logger log = LoggerFactory.getLogger(PaymentSagaCoordinator.class);
    private static final String TXN_REJECTED_TOPIC = "txn-rejected";

    private final PaymentTransactionRepository paymentRepository;
    private final AccountServiceClient accountServiceClient;
    private final BankFlowEventPublisher eventPublisher;
    private final TransactionTemplate transactionTemplate;
    private final ObjectMapper objectMapper = new ObjectMapper();

    public PaymentSagaCoordinator(
            PaymentTransactionRepository paymentRepository,
            AccountServiceClient accountServiceClient,
            BankFlowEventPublisher eventPublisher) {
        this(paymentRepository, accountServiceClient, eventPublisher, null);
    }

    @Autowired
    public PaymentSagaCoordinator(
            PaymentTransactionRepository paymentRepository,
            AccountServiceClient accountServiceClient,
            BankFlowEventPublisher eventPublisher,
            PlatformTransactionManager transactionManager) {
        this.paymentRepository = paymentRepository;
        this.accountServiceClient = accountServiceClient;
        this.eventPublisher = eventPublisher;
        this.transactionTemplate = transactionManager != null ? new TransactionTemplate(transactionManager) : null;
    }

    public void handleTransactionApproved(TransactionApprovedEvent event) {
        String txnId = event.transactionId();
        PaymentTransaction claimed = claimForApproval(txnId);
        if (claimed == null) {
            return;
        }

        try {
            accountServiceClient.debit(
                    claimed.getFromAccountId(),
                    claimed.getAmount(),
                    txnId,
                    claimed.getToAccountId(),
                    "Payment debit for " + txnId
            );
        } catch (Exception debitEx) {
            String errMsg = extractErrorMessage(debitEx);
            log.error("Source debit failed for txnId='{}': {}", txnId, errMsg, debitEx);
            updateSagaState(txnId, TransactionStatus.FAILED, "DEBIT_FAILED", errMsg);
            publishRejection(claimed, event.riskLevel(), "Source debit failed: " + errMsg);
            return;
        }

        updateSagaState(txnId, TransactionStatus.APPROVED, "CREDITING_DESTINATION", null);

        try {
            accountServiceClient.credit(
                    claimed.getToAccountId(),
                    claimed.getAmount(),
                    txnId,
                    claimed.getFromAccountId(),
                    "Payment credit for " + txnId
            );
            updateSagaState(txnId, TransactionStatus.COMPLETED, "COMPLETED", null);
            log.info("Saga completed successfully for txnId='{}'", txnId);
        } catch (Exception creditEx) {
            String creditErr = extractErrorMessage(creditEx);
            log.warn("Destination credit failed for txnId='{}'; initiating compensating refund: {}",
                    txnId, creditErr);
            updateSagaState(txnId, TransactionStatus.APPROVED, "COMPENSATING_SOURCE", creditErr);

            String refundTxnId = txnId + "-refund";
            try {
                accountServiceClient.credit(
                        claimed.getFromAccountId(),
                        claimed.getAmount(),
                        refundTxnId,
                        claimed.getToAccountId(),
                        "Compensating refund for failed credit on " + txnId
                );
                String compReason = "Destination credit failed (" + creditErr + "); source refunded";
                updateSagaState(txnId, TransactionStatus.COMPENSATED, "COMPENSATED", compReason);
                publishRejection(claimed, event.riskLevel(), compReason);
                log.info("Compensating refund succeeded for txnId='{}'", txnId);
            } catch (Exception refundEx) {
                String refundErr = extractErrorMessage(refundEx);
                log.error("CRITICAL: Compensating refund failed for txnId='{}': {}",
                        txnId, refundErr, refundEx);
                updateSagaState(
                        txnId,
                        TransactionStatus.FAILED,
                        "COMPENSATION_FAILED",
                        "Credit error: " + creditErr + " | Refund error: " + refundErr
                );
                publishRejection(claimed, event.riskLevel(), "Credit and refund failed: " + refundErr);
            }
        }
    }

    public void handleFraudAlert(FraudAlertEvent event) {
        String txnId = event.transactionId();
        String reason = event.rationale() != null && !event.rationale().isBlank()
                ? event.rationale()
                : "Rejected by fraud detection (" + event.risklevel() + ", score=" + event.riskScore() + ")";

        PaymentTransaction rejected = claimAndRejectForFraud(txnId, reason);
        if (rejected == null) {
            return;
        }

        log.info("Payment rejected due to fraud alert for txnId='{}' reason='{}'", txnId, reason);
        publishRejection(rejected, event.risklevel(), reason);
    }

    private PaymentTransaction claimForApproval(String txnId) {
        return runInTransaction(() -> {
            PaymentTransaction payment = paymentRepository.findByIdForUpdate(txnId)
                    .or(() -> paymentRepository.findById(txnId))
                    .orElse(null);
            if (payment == null) {
                log.warn("Received TransactionApprovedEvent for unknown payment txnId='{}'", txnId);
                return null;
            }
            if (payment.getStatus() != TransactionStatus.PENDING_FRAUD_CHECK
                    && payment.getStatus() != TransactionStatus.INITIATED
                    && payment.getStatus() != TransactionStatus.FRAUD_FLAGGED) {
                log.info("Skipping duplicate or already-claimed approval for txnId='{}' status={}",
                        txnId, payment.getStatus());
                return null;
            }
            payment.setStatus(TransactionStatus.APPROVED);
            payment.setSagaState("DEBITING_SOURCE");
            payment.setFailureReason(null);
            return paymentRepository.saveAndFlush(payment);
        });
    }

    private PaymentTransaction claimAndRejectForFraud(String txnId, String reason) {
        return runInTransaction(() -> {
            PaymentTransaction payment = paymentRepository.findByIdForUpdate(txnId)
                    .or(() -> paymentRepository.findById(txnId))
                    .orElse(null);
            if (payment == null) {
                log.warn("Received FraudAlertEvent for unknown payment txnId='{}'", txnId);
                return null;
            }
            if (payment.getStatus() != TransactionStatus.PENDING_FRAUD_CHECK
                    && payment.getStatus() != TransactionStatus.INITIATED
                    && payment.getStatus() != TransactionStatus.FRAUD_FLAGGED) {
                log.info("Skipping duplicate or already-finalized fraud alert for txnId='{}' status={}",
                        txnId, payment.getStatus());
                return null;
            }
            payment.setStatus(TransactionStatus.REJECTED);
            payment.setSagaState("REJECTED_BY_FRAUD");
            payment.setFailureReason(boundReason(reason));
            return paymentRepository.saveAndFlush(payment);
        });
    }

    protected void updateSagaState(
            String txnId,
            TransactionStatus status,
            String sagaState,
            String failureReason) {
        runInTransaction(() -> {
            paymentRepository.findByIdForUpdate(txnId)
                    .or(() -> paymentRepository.findById(txnId))
                    .ifPresent(payment -> {
                        payment.setStatus(status);
                        payment.setSagaState(sagaState);
                        payment.setFailureReason(boundReason(failureReason));
                        paymentRepository.saveAndFlush(payment);
                    });
            return null;
        });
    }

    private <T> T runInTransaction(java.util.function.Supplier<T> action) {
        if (transactionTemplate != null) {
            return transactionTemplate.execute(status -> action.get());
        }
        return action.get();
    }

    private void publishRejection(PaymentTransaction payment, RiskLevel riskLevel, String reason) {
        TransactionRejectedEvent rejectedEvent = new TransactionRejectedEvent(
                "evt-" + UUID.randomUUID(),
                payment.getId(),
                payment.getFromAccountId(),
                payment.getToAccountId(),
                payment.getAmount(),
                riskLevel,
                boundReason(reason),
                Instant.now()
        );
        eventPublisher.publish(TXN_REJECTED_TOPIC, payment.getId(), rejectedEvent);
    }

    private String boundReason(String reason) {
        return reason != null && reason.length() > 512 ? reason.substring(0, 512) : reason;
    }

    private String extractErrorMessage(Exception ex) {
        if (ex instanceof HttpStatusCodeException httpEx) {
            String body = httpEx.getResponseBodyAsString();
            if (body != null && !body.isBlank()) {
                try {
                    JsonNode node = objectMapper.readTree(body);
                    if (node.hasNonNull("message")) {
                        return node.get("message").asText();
                    }
                } catch (Exception ignored) {
                }
                return body;
            }
        }
        return ex.getMessage() != null ? ex.getMessage() : ex.getClass().getSimpleName();
    }
}