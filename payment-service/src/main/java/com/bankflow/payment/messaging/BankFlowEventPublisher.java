package com.bankflow.payment.messaging;

import java.util.concurrent.CompletableFuture;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.kafka.support.SendResult;
import org.springframework.stereotype.Component;

@Component
public class BankFlowEventPublisher {
    private static final Logger log = LoggerFactory.getLogger(BankFlowEventPublisher.class);

    private final KafkaTemplate<String, Object> kafkaTemplate;

    public BankFlowEventPublisher(KafkaTemplate<String, Object> kafkaTemplate)
    {
        this.kafkaTemplate = kafkaTemplate;
    }

    public <T> CompletableFuture<SendResult<String, Object>> publish(String topic, String key, T payload) {
        log.info("Publishing event to topic='{}' with key='{}'", topic, key);
        CompletableFuture<SendResult<String, Object>> future = kafkaTemplate.send(topic, key, payload);

        future.whenComplete((result, ex) -> {
            if (ex != null) {
                log.error("Failed to publish event to topic='{}' with key='{}' : {}", topic, key, ex.getMessage(), ex);
            }
            else if (result != null && result.getRecordMetadata() != null) {
                log.debug("Published event to topic='{}' partition={} offset={} key='{}'",
                        result.getRecordMetadata().topic(), result.getRecordMetadata().partition(), result.getRecordMetadata().offset(), key);
            }
        });
        return future;
    }
}
