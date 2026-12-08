package com.bankflow.payment.config;

import org.apache.kafka.clients.admin.NewTopic;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.kafka.config.TopicBuilder;

@Configuration
public class KafkaTopicConfig {
    @Value("${bankflow.kafka.replication-factor:1}")
    private int replicationFactor;

    @Bean
    public NewTopic txnEventsTopic() {
        return TopicBuilder.name("txn-events")
                .partitions(4)
                .replicas(replicationFactor)
                .build();
    }

    @Bean
    public NewTopic txnApprovedTopic() {
        return TopicBuilder.name("txn-approved")
                .partitions(4)
                .replicas(replicationFactor)
                .build();
    }

    @Bean
    public NewTopic fraudAlertsTopic() {
        return TopicBuilder.name("fraud-alerts")
                .partitions(4)
                .replicas(replicationFactor)
                .build();
    }

    @Bean
    public NewTopic txnRejectedTopic() {
        return TopicBuilder.name("txn-rejected")
                .partitions(4)
                .replicas(replicationFactor)
                .build();
    }

    @Bean
    public NewTopic accountEventsTopic() {
        return TopicBuilder.name("account-events")
                .partitions(1)
                .replicas(replicationFactor)
                .build();
    }

    @Bean
    public NewTopic balanceUpdatesTopic() {
        return TopicBuilder.name("balance-updates")
                .partitions(1)
                .replicas(replicationFactor)
                .build();
    }
}
