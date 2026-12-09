package com.bankflow.fraud.consumer;

import com.bankflow.common.events.TransactionInitiatedEvent;
import com.bankflow.fraud.service.FraudDetectionService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.stereotype.Component;

@Component
public class FraudTransactionConsumer {

    private static final Logger log = LoggerFactory.getLogger(FraudTransactionConsumer.class);

    private final FraudDetectionService fraudDetectionService;

    public FraudTransactionConsumer(FraudDetectionService fraudDetectionService) {
        this.fraudDetectionService = fraudDetectionService;
    }

    @KafkaListener(
            topics = "txn-events",
            groupId = "${spring.kafka.consumer.group-id:fraud-detection-group}",
            containerFactory = "kafkaListenerContainerFactory"
    )
    public void onTransactionInitiated(TransactionInitiatedEvent event) {
        log.info("Consumed TransactionInitiatedEvent from txn-events: txnId='{}' amount={}",
                event.transactionId(), event.amount());
        fraudDetectionService.evaluateEvent(event);
    }
}