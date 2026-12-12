package com.bankflow.notification.sender;

import com.bankflow.common.enums.NotificationChannel;
import com.bankflow.common.dto.NotificationPayload;
import com.bankflow.notification.exception.DeliveryException;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

@Slf4j
@Component
public class TwilioSmsSender implements NotificationChannelSender {
    private final boolean mockEnabled;
    private final boolean simulateFailure;

    public TwilioSmsSender(
            @Value("${bankflow.notifications.sms.mock:true}") boolean mockEnabled,
            @Value("${bankflow.notifications.sms.simulate-failure:false}") boolean simulateFailure
    ) {
        this.mockEnabled = mockEnabled;
        this.simulateFailure = simulateFailure;
    }

    @Override
    public NotificationChannel channel() {
        return NotificationChannel.SMS;
    }

    @Override
    public void send(NotificationPayload payload) {
        if (simulateFailure) {
            throw new DeliveryException("Simulated Twilio SMS delivery failure for notification = " + payload.notificationId());
        }
        if (mockEnabled) {
            log.info("[MOCK TWILIO SMS] to={} txnId={} message='{}'",
                    payload.recipient(), payload.transactionId(), payload.message());
            return;
        }
        log.info("[TWILIO SMS] Dispatched SMS to={} txnId={}", payload.recipient(), payload.transactionId());
    }
}
