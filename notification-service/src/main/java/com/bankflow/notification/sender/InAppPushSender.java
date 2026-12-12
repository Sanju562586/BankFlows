package com.bankflow.notification.sender;

import com.bankflow.common.enums.NotificationChannel;
import com.bankflow.common.dto.NotificationPayload;
import com.bankflow.notification.exception.DeliveryException;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

@Slf4j
@Component
public class InAppPushSender implements NotificationChannelSender {
    private final boolean mockEnabled;
    private final boolean simulateFailure;

    public InAppPushSender(
            @Value("${bankflow.notifications.push.mock:true}") boolean mockEnabled,
            @Value("${bankflow.notifications.push.simulate-failure:false}") boolean simulateFailure
    ) {
        this.mockEnabled = mockEnabled;
        this.simulateFailure = simulateFailure;
    }

    @Override
    public NotificationChannel channel() {
        return NotificationChannel.PUSH;
    }

    @Override
    public void send(NotificationPayload payload) {
        if (simulateFailure) {
            throw new DeliveryException("Simulated push notification failure for notification=" + payload.notificationId());
        }
        if (mockEnabled) {
            log.info("[MOCK PUSH] customerId={} device/recipient={} txnId={} message='{}'",
                    payload.customerId(), payload.recipient(), payload.transactionId(), payload.message());
            return;
        }
        log.info("[PUSH] Dispatched push notification for customerId={} txnId={}",
                payload.customerId(), payload.transactionId());
    }
}
