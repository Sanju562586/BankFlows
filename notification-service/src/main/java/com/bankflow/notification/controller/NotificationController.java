package com.bankflow.notification.controller;

import com.bankflow.common.enums.NotificationChannel;
import com.bankflow.common.dto.NotificationPayload;
import com.bankflow.notification.model.NotificationRecord;
import com.bankflow.notification.service.NotificationDispatcher;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/notifications")
@RequiredArgsConstructor
public class NotificationController {

    private final NotificationDispatcher dispatcher;

    public record TestNotificationRequest(
            String customerId,
            String transactionId,
            NotificationChannel channel,
            String recipient,
            String subject,
            String message
    ) {
    }

    @GetMapping
    public ResponseEntity<List<NotificationRecord>> getAllNotifications() {
        return ResponseEntity.ok(dispatcher.getAllRecords());
    }

    @GetMapping("/feed")
    public ResponseEntity<List<NotificationRecord>> getFeed(
            @RequestParam(name = "limit", defaultValue = "50") int limit
    ) {
        return ResponseEntity.ok(dispatcher.getFeed(limit));
    }

    @GetMapping("/customer/{customerId}")
    public ResponseEntity<List<NotificationRecord>> getByCustomer(@PathVariable("customerId") String customerId) {
        return ResponseEntity.ok(dispatcher.getByCustomerId(customerId));
    }

    @PostMapping("/test")
    public ResponseEntity<NotificationRecord> sendTestNotification(@RequestBody(required = false) TestNotificationRequest req) {
        NotificationPayload payload = new NotificationPayload(
                "notif-" + UUID.randomUUID().toString().substring(0, 8),
                req != null && req.customerId() != null ? req.customerId() : "cust-demo-01",
                req != null && req.transactionId() != null ? req.transactionId() : "txn-test-001",
                req != null && req.recipient() != null ? req.recipient() : "+91-9876543210",
                req != null && req.subject() != null ? req.subject() : "BankFlow Test Notification",
                req != null && req.message() != null ? req.message() : "Test notification from BankFlow Notification Service",
                req != null && req.channel() != null ? req.channel() : NotificationChannel.SMS,
                Instant.now()
        );

        NotificationRecord record = dispatcher.dispatch(payload);
        return ResponseEntity.ok(record);
    }
}