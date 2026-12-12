package com.bankflow.notification;

import com.bankflow.common.dto.NotificationPayload;
import com.bankflow.common.enums.NotificationChannel;
import com.bankflow.notification.exception.DeliveryException;
import com.bankflow.notification.model.NotificationRecord;
import com.bankflow.notification.model.NotificationStatus;
import com.bankflow.notification.sender.NotificationChannelSender;
import com.bankflow.notification.service.NotificationDispatcher;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.AnnotationConfigApplicationContext;
import org.springframework.context.annotation.Configuration;
import org.springframework.retry.annotation.EnableRetry;

import java.time.Instant;
import java.util.List;
import java.util.concurrent.atomic.AtomicInteger;

import static org.assertj.core.api.Assertions.assertThat;

class NotificationServiceApplicationTests {

    @Test
    void shouldDispatchNotificationSuccessfully() {
        NotificationChannelSender sender = new NotificationChannelSender() {
            @Override
            public NotificationChannel channel() {
                return NotificationChannel.SMS;
            }

            @Override
            public void send(NotificationPayload payload) {
                // succeeds
            }
        };

        NotificationDispatcher dispatcher = new NotificationDispatcher(List.of(sender), 50);
        NotificationPayload payload = new NotificationPayload(
                "notif-ok-1",
                "acc-101",
                "txn-101",
                "acc-101",
                "Approved",
                "Payment approved",
                NotificationChannel.SMS,
                Instant.now()
        );

        NotificationRecord record = dispatcher.dispatch(payload);
        assertThat(record.getStatus()).isEqualTo(NotificationStatus.SENT);
        assertThat(record.getAttempts()).isEqualTo(1);
        assertThat(dispatcher.getByCustomerId("acc-101")).hasSize(1);
    }

    @Test
    void shouldRecordFailedStatusAfterDeliveryFailure() {
        AtomicInteger attempts = new AtomicInteger();
        NotificationChannelSender failingSender = new NotificationChannelSender() {
            @Override
            public NotificationChannel channel() {
                return NotificationChannel.EMAIL;
            }

            @Override
            public void send(NotificationPayload payload) {
                attempts.incrementAndGet();
                throw new DeliveryException("SMTP timeout");
            }
        };

        try (AnnotationConfigApplicationContext ctx = new AnnotationConfigApplicationContext()) {
            ctx.register(RetryTestConfig.class);
            ctx.registerBean(NotificationDispatcher.class, () -> new NotificationDispatcher(List.of(failingSender), 50));
            ctx.refresh();
            NotificationDispatcher proxiedDispatcher = ctx.getBean(NotificationDispatcher.class);

            NotificationPayload payload = new NotificationPayload(
                    "notif-fail-1",
                    "acc-102",
                    "txn-102",
                    "acc-102",
                    "Alert",
                    "Fraud alert",
                    NotificationChannel.EMAIL,
                    Instant.now()
            );

            NotificationRecord record = proxiedDispatcher.dispatch(payload);
            assertThat(record.getStatus()).isEqualTo(NotificationStatus.FAILED);
            assertThat(record.getAttempts()).isEqualTo(3);
            assertThat(attempts.get()).isEqualTo(3);
            assertThat(record.getLastError()).contains("SMTP timeout");
        }
    }

    @Configuration
    @EnableRetry
    static class RetryTestConfig {
    }
}