package com.bankflow.payment.consumer;

import com.bankflow.common.events.FraudAlertEvent;
import com.bankflow.common.events.TransactionApprovedEvent;
import com.bankflow.payment.saga.PaymentSagaCoordinator;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.stereotype.Component;

@Component
public class PaymentEventConsumer {

    private static final Logger log = LoggerFactory.getLogger(PaymentEventConsumer.class);

    private final PaymentSagaCoordinator sagaCoordinator;

    public PaymentEventConsumer(PaymentSagaCoordinator sagaCoordinator) {
        this.sagaCoordinator = sagaCoordinator;
    }

    @KafkaListener(
            topics = "txn-approved",
            groupId = "payment-saga-approved-group",
            containerFactory = "kafkaListenerContainerFactory"
    )
    public void onTransactionApproved(TransactionApprovedEvent event) {
        log.info("Consumed TransactionApprovedEvent from txn-approved: txnId='{}'", event.transactionId());
        sagaCoordinator.handleTransactionApproved(event);
    }

    @KafkaListener(
            topics = "fraud-alerts",
            groupId = "payment-saga-alerts-group",
            containerFactory = "kafkaListenerContainerFactory"
    )
    public void onFraudAlert(FraudAlertEvent event) {
        log.info("Consumed FraudAlertEvent from fraud-alerts: txnId='{}' riskScore={}",
                event.transactionId(), event.riskScore());
        sagaCoordinator.handleFraudAlert(event);
    }
}