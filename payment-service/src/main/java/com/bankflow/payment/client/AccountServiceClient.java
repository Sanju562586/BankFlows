package com.bankflow.payment.client;

import com.bankflow.common.dto.BalanceOperationRequest;
import java.math.BigDecimal;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestTemplate;

@Component
public class AccountServiceClient {

    private static final Logger log = LoggerFactory.getLogger(AccountServiceClient.class);

    private final RestTemplate restTemplate;
    private final String accountServiceUrl;

    public AccountServiceClient(
            RestTemplate restTemplate,
            @Value("${bankflow.services.account.url:http://localhost:8081}") String accountServiceUrl) {
        this.restTemplate = restTemplate;
        this.accountServiceUrl = accountServiceUrl;
    }

    public void debit(String accountId, BigDecimal amount, String transactionId, String description) {
        debit(accountId, amount, transactionId, null, description);
    }

    public void debit(
            String accountId,
            BigDecimal amount,
            String transactionId,
            String counterpartyAccountId,
            String description) {
        executeBalanceOperation(accountId, "DEBIT", amount, transactionId, counterpartyAccountId, description);
    }

    public void credit(String accountId, BigDecimal amount, String transactionId, String description) {
        credit(accountId, amount, transactionId, null, description);
    }

    public void credit(
            String accountId,
            BigDecimal amount,
            String transactionId,
            String counterpartyAccountId,
            String description) {
        executeBalanceOperation(accountId, "CREDIT", amount, transactionId, counterpartyAccountId, description);
    }

    private void executeBalanceOperation(
            String accountId,
            String operationType,
            BigDecimal amount,
            String transactionId,
            String counterpartyAccountId,
            String description) {
        String url = accountServiceUrl + "/accounts/" + accountId + "/balance";
        BalanceOperationRequest body = new BalanceOperationRequest(
                transactionId,
                operationType,
                amount,
                counterpartyAccountId,
                description
        );

        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        headers.set("X-Transaction-Id", transactionId);

        HttpEntity<BalanceOperationRequest> entity = new HttpEntity<>(body, headers);
        log.info("Calling Account Service [{}] on account='{}' txnId='{}' amount={}",
                operationType, accountId, transactionId, amount);
        ResponseEntity<String> response = restTemplate.postForEntity(url, entity, String.class);
        if (!response.getStatusCode().is2xxSuccessful()) {
            throw new IllegalStateException(
                    "Account service returned non-2xx status " + response.getStatusCode()
                            + " for " + operationType + " on account " + accountId);
        }
    }
}