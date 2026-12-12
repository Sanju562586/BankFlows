package com.bankflow.payment.saga;

import com.bankflow.common.enums.TransactionStatus;
import com.bankflow.common.events.FraudAlertEvent;
import com.bankflow.common.events.TransactionApprovedEvent;
import com.bankflow.common.events.TransactionRejectedEvent;
import com.bankflow.payment.client.AccountServiceClient;
import com.bankflow.payment.domain.PaymentTransaction;
import com.bankflow.payment.messaging.BankFlowEventPublisher;
import com.bankflow.payment.repository.PaymentTransactionRepository;
import java.time.Instant;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class PaymentSagaCoordinator {

    private static final Logger log = LoggerFactory.getLogger(PaymentSagaCoordinator.class);
    private static final String TXN_REJECTED_TOPIC = "txn-rejected";

    private final PaymentTransactionRepository paymentRepository;
    private final AccountServiceClient accountServiceClient;
    private final BankFlowEventPublisher eventPublisher;

    public PaymentSagaCoordinator(
            PaymentTransactionRepository paymentRepository,
            AccountServiceClient accountServiceClient,
            BankFlowEventPublisher eventPublisher) {
        this.paymentRepository = paymentRepository;
        this.accountServiceClient = accountServiceClient;
        this.eventPublisher = eventPublisher;
    }

    public void handleTransactionApproved(TransactionApprovedEvent event) {
        String txnId = event.transactionId();
        PaymentTransaction payment = paymentRepository.findById(txnId).orElse(null);
        if (payment == null) {
            log.warn("Received TransactionApprovedEvent for unknown payment txnId='{}'", txnId);
            return;
        }

        if (payment.getStatus() == TransactionStatus.COMPLETED
                || payment.getStatus() == TransactionStatus.REJECTED
                || payment.getStatus() == TransactionStatus.COMPENSATED) {
            log.info("Skipping duplicate or already-finalized approval for txnId='{}' status={}",
                    txnId, payment.getStatus());
            return;
        }

        updateSagaState(txnId, TransactionStatus.APPROVED, "DEBITING_SOURCE", null);

        try {
            accountServiceClient.debit(
                    payment.getFromAccountId(),
                    payment.getAmount(),
                    txnId,
                    payment.getToAccountId(),
                    "Payment debit for " + txnId
            );
        } catch (Exception debitEx) {
            log.error("Source debit failed for txnId='{}': {}", txnId, debitEx.getMessage(), debitEx);
            updateSagaState(txnId, TransactionStatus.FAILED, "DEBIT_FAILED", debitEx.getMessage());
            return;
        }

        updateSagaState(txnId, TransactionStatus.APPROVED, "CREDITING_DESTINATION", null);

        try {
            accountServiceClient.credit(
                    payment.getToAccountId(),
                    payment.getAmount(),
                    txnId,
                    payment.getFromAccountId(),
                    "Payment credit for " + txnId
            );
            updateSagaState(txnId, TransactionStatus.COMPLETED, "COMPLETED", null);
            log.info("Saga completed successfully for txnId='{}'", txnId);
        } catch (Exception creditEx) {
            log.warn("Destination credit failed for txnId='{}'; initiating compensating refund: {}",
                    txnId, creditEx.getMessage());
            updateSagaState(txnId, TransactionStatus.APPROVED, "COMPENSATING_SOURCE", creditEx.getMessage());

            String refundTxnId = txnId + "-refund";
            try {
                accountServiceClient.credit(
                        payment.getFromAccountId(),
                        payment.getAmount(),
                        refundTxnId,
                        payment.getToAccountId(),
                        "Compensating refund for failed credit on " + txnId
                );
                updateSagaState(txnId, TransactionStatus.COMPENSATED, "COMPENSATED", creditEx.getMessage());
                log.info("Compensating refund succeeded for txnId='{}'", txnId);
            } catch (Exception refundEx) {
                log.error("CRITICAL: Compensating refund failed for txnId='{}': {}",
                        txnId, refundEx.getMessage(), refundEx);
                updateSagaState(
                        txnId,
                        TransactionStatus.FAILED,
                        "COMPENSATION_FAILED",
                        "Credit error: " + creditEx.getMessage() + " | Refund error: " + refundEx.getMessage()
                );
            }
        }
    }

    public void handleFraudAlert(FraudAlertEvent event) {
        String txnId = event.transactionId();
        PaymentTransaction payment = paymentRepository.findById(txnId).orElse(null);
        if (payment == null) {
            log.warn("Received FraudAlertEvent for unknown payment txnId='{}'", txnId);
            return;
        }

        if (payment.getStatus() == TransactionStatus.COMPLETED
                || payment.getStatus() == TransactionStatus.REJECTED
                || payment.getStatus() == TransactionStatus.COMPENSATED) {
            log.info("Skipping duplicate or already-finalized fraud alert for txnId='{}' status={}",
                    txnId, payment.getStatus());
            return;
        }

        String reason = event.rationale() != null && !event.rationale().isBlank()
                ? event.rationale()
                : "Rejected by fraud detection (" + event.risklevel() + ", score=" + event.riskScore() + ")";

        updateSagaState(txnId, TransactionStatus.REJECTED, "REJECTED_BY_FRAUD", reason);
        log.info("Payment rejected due to fraud alert for txnId='{}' reason='{}'", txnId, reason);

        TransactionRejectedEvent rejectedEvent = new TransactionRejectedEvent(
                UUID.randomUUID().toString(),
                txnId,
                payment.getFromAccountId(),
                payment.getToAccountId(),
                payment.getAmount(),
                event.risklevel(),
                reason,
                Instant.now()
        );
        eventPublisher.publish(TXN_REJECTED_TOPIC, txnId, rejectedEvent);
    }

    @Transactional
    protected void updateSagaState(
            String txnId,
            TransactionStatus status,
            String sagaState,
            String failureReason) {
        paymentRepository.findById(txnId).ifPresent(payment -> {
            payment.setStatus(status);
            payment.setSagaState(sagaState);
            String boundedReason = failureReason != null && failureReason.length() > 512
                    ? failureReason.substring(0, 512)
                    : failureReason;
            payment.setFailureReason(boundedReason);
            paymentRepository.save(payment);
        });
    }
}