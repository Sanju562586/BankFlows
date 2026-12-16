package com.bankflow.notification.consumer;

import com.bankflow.common.dto.NotificationPayload;
import com.bankflow.common.enums.NotificationChannel;
import com.bankflow.common.events.AccountCreatedEvent;
import com.bankflow.common.events.FraudAlertEvent;
import com.bankflow.common.events.TransactionApprovedEvent;
import com.bankflow.common.events.TransactionRejectedEvent;
import com.bankflow.notification.service.NotificationDispatcher;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.web.client.RestTemplateBuilder;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestTemplate;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

@Slf4j
@Component
@RequiredArgsConstructor
public class NotificationKafkaConsumer {
    private final NotificationDispatcher dispatcher;
    private final Map<String, AccountContact> accountContactCache = new ConcurrentHashMap<>();
    private final RestTemplate accountLookupClient = new RestTemplateBuilder()
            .setConnectTimeout(Duration.ofMillis(800))
            .setReadTimeout(Duration.ofMillis(1200))
            .build();

    @Value("${bankflow.services.account.url:http://localhost:8081}")
    private String accountServiceUrl;

    public record AccountContact(String customerId, String email, String phoneNumber) {
    }

    @KafkaListener(
            topics = "account-events",
            groupId = "notification-account-events-group"
    )
    public void onAccountCreated(AccountCreatedEvent event) {
        if (event.accountId() != null) {
            accountContactCache.put(
                    event.accountId(),
                    new AccountContact(event.customerId(), event.email(), event.phoneNumber())
            );
        }
    }

    @KafkaListener(
            topics = "txn-approved",
            groupId = "notification-txn-approved-group"
    )
    public void onTransactionApproved(TransactionApprovedEvent event) {
        log.info("Received TransactionApprovedEvent for txnId={} from={} amount={} riskLevel={}",
                event.transactionId(), event.fromAccountId(), event.amount(), event.riskLevel());

        String text = String.format(
                "BankFlow: Payment %s of ₹%s from %s was approved (risk=%s).",
                event.transactionId(), event.amount(), event.fromAccountId(), event.riskLevel()
        );

        dispatchAcrossChannels(
                event.fromAccountId(),
                event.transactionId(),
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
                "BankFlow: Payment %s of ₹%s was not completed. Reason: %s",
                event.transactionId(), event.amount(), event.reason()
        );

        dispatchAcrossChannels(
                event.fromAccountId(),
                event.transactionId(),
                "Payment Update - " + event.transactionId(),
                text
        );
    }

    private void dispatchAcrossChannels(
            String accountId,
            String transactionId,
            String subject,
            String message
    ) {
        AccountContact contact = resolveAccountContact(accountId);
        String customerId = (contact != null && contact.customerId() != null && !contact.customerId().isBlank())
                ? contact.customerId()
                : accountId;

        for (NotificationChannel channel : List.of(NotificationChannel.SMS, NotificationChannel.EMAIL, NotificationChannel.PUSH)) {
            String recipient = switch (channel) {
                case SMS -> (contact != null && contact.phoneNumber() != null && !contact.phoneNumber().isBlank())
                        ? contact.phoneNumber()
                        : accountId;
                case EMAIL -> (contact != null && contact.email() != null && !contact.email().isBlank())
                        ? contact.email()
                        : accountId;
                case PUSH -> customerId;
            };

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

    private AccountContact resolveAccountContact(String accountId) {
        if (accountId == null || accountId.isBlank()) {
            return null;
        }
        AccountContact cached = accountContactCache.get(accountId);
        if (cached != null) {
            return cached;
        }
        if (accountServiceUrl == null || accountServiceUrl.isBlank()) {
            return null;
        }
        try {
            @SuppressWarnings("unchecked")
            Map<String, Object> acc = accountLookupClient.getForObject(
                    accountServiceUrl + "/accounts/" + accountId,
                    Map.class
            );
            if (acc != null) {
                AccountContact resolved = new AccountContact(
                        acc.get("customerId") != null ? String.valueOf(acc.get("customerId")) : null,
                        acc.get("email") != null ? String.valueOf(acc.get("email")) : null,
                        acc.get("phoneNumber") != null ? String.valueOf(acc.get("phoneNumber")) : null
                );
                accountContactCache.put(accountId, resolved);
                return resolved;
            }
        } catch (Exception ex) {
            log.debug("Account contact lookup skipped for accountId={}: {}", accountId, ex.getMessage());
        }
        return null;
    }
}
