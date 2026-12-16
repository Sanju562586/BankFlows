package com.bankflow.notification.service;

import com.bankflow.common.enums.NotificationChannel;
import com.bankflow.common.dto.NotificationPayload;
import com.bankflow.notification.exception.DeliveryException;
import com.bankflow.notification.model.NotificationRecord;
import com.bankflow.notification.model.NotificationStatus;
import com.bankflow.notification.sender.NotificationChannelSender;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.retry.annotation.Backoff;
import org.springframework.retry.annotation.Recover;
import org.springframework.retry.annotation.Retryable;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

@Slf4j
@Service
public class NotificationDispatcher {
    private final Map<NotificationChannel, NotificationChannelSender> senders = new EnumMap<>(NotificationChannel.class);
    private final Map<String, NotificationRecord> recordsById = new ConcurrentHashMap<>();
    private final Deque<String> insertionOrder = new ArrayDeque<>();
    private final int maxHistory;

    public NotificationDispatcher(
            List<NotificationChannelSender> channelSenders,
            @Value("${bankflow.notifications.max-history:200}") int maxHistory
    ) {
        for (NotificationChannelSender sender : channelSenders) {
            this.senders.put(sender.channel(), sender);
        }
        this.maxHistory = Math.max(10, maxHistory);
    }

    @Retryable(
            retryFor = DeliveryException.class,
            maxAttempts = 3,
            backoff = @Backoff(delay = 1000L, multiplier = 2.0, maxDelay = 8000L)
    )

    public NotificationRecord dispatch(NotificationPayload payload) {
        String notificationId = resolveNotificationId(payload);
        NotificationPayload effectivePayload = (payload.notificationId() != null && !payload.notificationId().isBlank())
                ? payload
                : new NotificationPayload(
                        notificationId,
                        payload.customerId(),
                        payload.transactionId(),
                        payload.recipient(),
                        payload.subject(),
                        payload.message(),
                        payload.channel(),
                        payload.createdAt()
                );

        NotificationRecord record = recordsById.computeIfAbsent(notificationId, id -> createInitialRecord(id, effectivePayload));
        int attemptNumber = record.getAttempts() + 1;
        record.setAttempts(attemptNumber);
        record.setStatus(attemptNumber == 1 ? NotificationStatus.PENDING : NotificationStatus.RETRYING);
        record.setUpdatedAt(Instant.now());

        log.info("Dispatching notificationId={} channel={} attempt={} txnId={}",
                notificationId, effectivePayload.channel(), attemptNumber, effectivePayload.transactionId());

        NotificationChannelSender sender = senders.get(effectivePayload.channel());
        if (sender == null) {
            String err = "No sender registered for channel " + effectivePayload.channel();
            record.setStatus(NotificationStatus.FAILED);
            record.setLastError(err);
            record.setUpdatedAt(Instant.now());
            throw new DeliveryException(err);
        }

        try {
            sender.send(effectivePayload);
            record.setStatus(NotificationStatus.SENT);
            record.setLastError(null);
            record.setUpdatedAt(Instant.now());
            return record;
        } catch (DeliveryException ex) {
            record.setLastError(ex.getMessage());
            record.setUpdatedAt(Instant.now());
            log.warn("Notification dispatch attempt {} failed for notificationId={}: {}",
                    attemptNumber, notificationId, ex.getMessage());
            throw ex;
        }
    }

    @Recover
    public NotificationRecord recover(DeliveryException ex, NotificationPayload payload) {
        String notificationId = resolveNotificationId(payload);
        NotificationRecord record = recordsById.get(notificationId);

        if (record == null) {
            record = createInitialRecord(notificationId, payload);
            record.setAttempts(3);
            recordsById.put(notificationId, record);
            appendToHistory(notificationId);
        }

        record.setStatus(NotificationStatus.FAILED);
        record.setLastError(ex.getMessage());
        record.setUpdatedAt(Instant.now());

        log.error("Notification permanently FAILED after retries: notificationId={} channel={} txnId={} reason={}",
                record.getNotificationId(), record.getChannel(), record.getTransactionId(), ex.getMessage());

        return record;
    }

    private String resolveNotificationId(NotificationPayload payload) {
        if (payload.notificationId() != null && !payload.notificationId().isBlank()) {
            return payload.notificationId().trim();
        }
        String raw = String.join("|",
                String.valueOf(payload.customerId()),
                String.valueOf(payload.transactionId()),
                String.valueOf(payload.channel()),
                String.valueOf(payload.createdAt())
        );
        return "notif-" + UUID.nameUUIDFromBytes(raw.getBytes(java.nio.charset.StandardCharsets.UTF_8))
                .toString().substring(0, 8);
    }

    public List<NotificationRecord> getAllRecords() {
        synchronized (insertionOrder) {
            List<NotificationRecord> result = new ArrayList<>(insertionOrder.size());
            var it = insertionOrder.descendingIterator();
            while (it.hasNext()) {
                NotificationRecord rec = recordsById.get(it.next());
                if (rec != null) {
                    result.add(rec);
                }
            }
            return result;
        }
    }

    public List<NotificationRecord> getFeed(int limit) {
        List<NotificationRecord> all = getAllRecords();
        int safeLimit = Math.max(1, Math.min(limit, maxHistory));
        return all.subList(0, Math.min(safeLimit, all.size()));
    }

    public List<NotificationRecord> getByCustomerId(String customerId) {
        if (customerId == null || customerId.isBlank()) {
            return List.of();
        }
        return getAllRecords().stream()
                .filter(r -> customerId.equals(r.getCustomerId()))
                .toList();
    }

    private NotificationRecord createInitialRecord(String id, NotificationPayload payload) {
        Instant now = Instant.now();
        NotificationRecord record = NotificationRecord.builder()
                .notificationId(id)
                .customerId(payload.customerId())
                .transactionId(payload.transactionId())
                .channel(payload.channel())
                .recipient(payload.recipient())
                .subject(payload.subject())
                .message(payload.message())
                .status(NotificationStatus.PENDING)
                .attempts(0)
                .createdAt(now)
                .updatedAt(now)
                .build();
        appendToHistory(id);
        return record;
    }

    private void appendToHistory(String id) {
        synchronized (insertionOrder) {
            if (insertionOrder.contains(id)) {
                return;
            }
            insertionOrder.addLast(id);
            while (insertionOrder.size() > maxHistory) {
                String evictedId = insertionOrder.removeFirst();
                recordsById.remove(evictedId);
            }
        }
    }
}
