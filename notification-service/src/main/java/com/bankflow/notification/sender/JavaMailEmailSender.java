package com.bankflow.notification.sender;

import com.bankflow.common.enums.NotificationChannel;
import com.bankflow.common.dto.NotificationPayload;
import com.bankflow.notification.exception.DeliveryException;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.stereotype.Component;

@Slf4j
@Component
public class JavaMailEmailSender implements NotificationChannelSender {
    private final ObjectProvider<JavaMailSender> mailSenderProvider;
    private final boolean mockEnabled;
    private final boolean simulateFailure;

    public JavaMailEmailSender(
            ObjectProvider<JavaMailSender> mailSenderProvider,
            @Value("${bankflow.notifications.email.mock:true}") boolean mockEnabled,
            @Value("${bankflow.notifications.email.simulate-failure:false}") boolean simulateFailure
    ) {
        this.mailSenderProvider = mailSenderProvider;
        this.mockEnabled = mockEnabled;
        this.simulateFailure = simulateFailure;
    }

    @Override
    public NotificationChannel channel() {
        return NotificationChannel.EMAIL;
    }

    @Override
    public void send(NotificationPayload payload) {
        if (simulateFailure) {
            throw new DeliveryException("Simulated JavaMail SMTP failure for notification=" + payload.notificationId());
        }
        if (mockEnabled) {
            log.info("[MOCK EMAIL] to={} subject='{}' txnId={}",
                    payload.recipient(), payload.subject(), payload.transactionId());
            return;
        }
        JavaMailSender mailSender = mailSenderProvider.getIfAvailable();
        if (mailSender == null) {
            throw new DeliveryException("JavaMailSender is not configured (set spring.mail.host or enable mock mode)");
        }
        try {
            SimpleMailMessage message = new SimpleMailMessage();
            message.setTo(payload.recipient());
            message.setSubject(payload.subject() != null ? payload.subject() : "BankFlow Alert");
            message.setText(payload.message());
            mailSender.send(message);
        } catch (Exception ex) {
            throw new DeliveryException("Failed to send email via JavaMailSender", ex);
        }
    }
}
