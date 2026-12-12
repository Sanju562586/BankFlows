package com.bankflow.notification.sender;

import com.bankflow.common.enums.NotificationChannel;
import com.bankflow.common.dto.NotificationPayload;

public interface NotificationChannelSender {

    NotificationChannel channel();

    void send(NotificationPayload payload);
}
