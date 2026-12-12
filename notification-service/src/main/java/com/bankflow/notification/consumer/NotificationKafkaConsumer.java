package com.bankflow.notification.consumer;

import com.bankflow.common.dto.NotificationPayload;
import com.bankflow.common.enums.NotificationChannel;
import com.bankflow.common.events.FraudAlertEvent;
import com.bankflow.common.events.TransactionApprovedEvent;
import com.bankflow.common.events.TransactionRejectedEvent;
import com.bankflow.notification.service.NotificationDispatcher;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.stereotype.Component;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

@Slf4j
@Component
@RequiredArgsConstructor
public class NotificationKafkaConsumer {
    private final NotificationDispatcher dispatcher;

    @KafkaListener(
            topics = "txn-approved",
            groupId = "notification-txn-approved-group"
    )
    public void onTransactionApproved(TransactionApprovedEvent event) {
        log.info("Received TransactionApprovedEvent for txnId={} from={} amount={} riskLevel={}",
                event.transactionId(), event.fromAccountId(), event.amount(), event.riskLevel());

        String text = String.format(
                "BankFlow: Payment %s of %s from %s was approved (risk=%s).",
                event.transactionId(), event.amount(), event.fromAccountId(), event.riskLevel()
        );

        dispatchAcrossChannels(
                event.fromAccountId(),
                event.transactionId(),
                event.fromAccountId(),
                "Payment Approved - " + event.transactionId(),
                text
        );
    }

    @KafkaListener(
            topics = "fraud-alerts",
            groupId = "notification-fraud-alerts-group"
    )
    public void onFraudAlert(FraudAlertEvent event) {
        log.warn("Received FraudAlertEvent for txnId={} riskLevel={} score={}",
                event.transactionId(), event.risklevel(), event.riskScore());

        String text = String.format(
                "BankFlow Security Alert: Transaction %s flagged with risk %s (score=%.2f). Reason: %s",
                event.transactionId(), event.risklevel(), event.riskScore(), event.rationale()
        );

        dispatchAcrossChannels(
                event.fromAccountId(),
                event.transactionId(),
                event.fromAccountId(),
                "Fraud Alert - " + event.transactionId(),
                text
        );
    }

    @KafkaListener(
            topics = "txn-rejected",
            groupId = "notification-txn-rejected-group"
    )
    public void onTransactionRejected(TransactionRejectedEvent event) {
        log.info("Received TransactionRejectedEvent for txnId={} reason={}",
                event.transactionId(), event.reason());

        String text = String.format(
                "BankFlow: Payment %s of %s was rejected. Reason: %s",
                event.transactionId(), event.amount(), event.reason()
        );

        dispatchAcrossChannels(
                event.fromAccountId(),
                event.transactionId(),
                event.fromAccountId(),
                "Payment Rejected - " + event.transactionId(),
                text
        );
    }

    private void dispatchAcrossChannels(
            String customerId,
            String transactionId,
            String recipient,
            String subject,
            String message
    ) {
        for (NotificationChannel channel : List.of(NotificationChannel.SMS, NotificationChannel.EMAIL, NotificationChannel.PUSH)) {
            NotificationPayload payload = new NotificationPayload(
                    "notif-" + UUID.randomUUID().toString().substring(0, 8),
                    customerId,
                    transactionId,
                    recipient,
                    subject,
                    message,
                    channel,
                    Instant.now()
            );
            dispatcher.dispatch(payload);
        }
    }
}
