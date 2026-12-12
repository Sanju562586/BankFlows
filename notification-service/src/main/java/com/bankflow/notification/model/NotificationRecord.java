package com.bankflow.notification.model;

import com.bankflow.common.enums.NotificationChannel;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.Instant;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class NotificationRecord {
    private String notificationId;
    private String customerId;
    private String transactionId;
    private NotificationChannel channel;
    private String recipient;
    private String subject;
    private String message;
    private NotificationStatus status;
    private int attempts;
    private String lastError;
    private Instant createdAt;
    private Instant updatedAt;
}
