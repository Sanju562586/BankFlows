package com.bankflow.account.service;

import com.bankflow.account.dto.AccountResponse;
import com.bankflow.account.dto.AccountTransactionResponse;
import com.bankflow.account.dto.BalanceResponse;
import com.bankflow.account.dto.CreateAccountRequest;
import com.bankflow.account.dto.TransferRequest;
import com.bankflow.account.dto.TransferResponse;
import com.bankflow.account.entity.Account;
import com.bankflow.account.entity.AccountTransaction;
import com.bankflow.account.exception.AccountNotFoundException;
import com.bankflow.account.exception.InsufficientBalanceException;
import com.bankflow.account.exception.InvalidOperationException;
import com.bankflow.account.repository.AccountRepository;
import com.bankflow.account.repository.AccountTransactionRepository;
import com.bankflow.common.dto.BalanceOperationRequest;
import com.bankflow.common.events.AccountCreatedEvent;
import com.bankflow.common.events.BalanceUpdatedEvent;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.ThreadLocalRandom;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class AccountServiceImpl implements AccountService {

    private static final Logger log = LoggerFactory.getLogger(AccountServiceImpl.class);
    private static final String ACCOUNT_EVENTS_TOPIC = "account-events";
    private static final String BALANCE_UPDATES_TOPIC = "balance-updates";

    private final AccountRepository accountRepository;
    private final AccountTransactionRepository transactionRepository;
    private final KafkaTemplate<String, Object> kafkaTemplate;

    public AccountServiceImpl(
            AccountRepository accountRepository,
            AccountTransactionRepository transactionRepository,
            KafkaTemplate<String, Object> kafkaTemplate
    ) {
        this.accountRepository = accountRepository;
        this.transactionRepository = transactionRepository;
        this.kafkaTemplate = kafkaTemplate;
    }

    @Override
    @Transactional
    public AccountResponse createAccount(CreateAccountRequest request) {
        String id = "acc-" + UUID.randomUUID().toString().substring(0, 8);
        String accountNumber = generateUniqueAccountNumber();
        BigDecimal openingBalance = request.initialBalance() != null ? request.initialBalance() : BigDecimal.ZERO;

        Account account = new Account();
        account.setId(id);
        account.setAccountNumber(accountNumber);
        account.setCustomerId(request.customerId());
        account.setCustomerName(request.customerName());
        account.setEmail(request.email());
        account.setPhoneNumber(request.phoneNumber());
        account.setCurrency(request.currency() != null && !request.currency().isBlank() ? request.currency() : "INR");
        account.setBalance(openingBalance);
        account.setStatus("ACTIVE");

        Account saved = accountRepository.save(account);

        if (openingBalance.compareTo(BigDecimal.ZERO) > 0) {
            recordLedgerEntry(
                    "init-" + UUID.randomUUID().toString().substring(0, 8),
                    saved.getId(),
                    openingBalance,
                    "CREDIT",
                    "Initial Deposit",
                    null,
                    saved.getBalance()
            );
        }

        publishAccountCreated(saved);
        return toAccountResponse(saved);
    }

    @Override
    @Transactional(readOnly = true)
    public List<AccountResponse> getAllAccounts() {
        return accountRepository.findAll(Sort.by(Sort.Direction.DESC, "createdAt")).stream()
                .map(this::toAccountResponse)
                .toList();
    }

    @Override
    @Transactional(readOnly = true)
    public AccountResponse getAccount(String accountIdentifier) {
        return toAccountResponse(findAccountByIdOrNumber(accountIdentifier));
    }

    @Override
    @Transactional(readOnly = true)
    public BalanceResponse getBalance(String accountIdentifier) {
        Account account = findAccountByIdOrNumber(accountIdentifier);
        return new BalanceResponse(
                account.getId(),
                account.getAccountNumber(),
                account.getCurrency(),
                account.getBalance(),
                account.getUpdatedAt()
        );
    }

    @Override
    @Transactional
    public BalanceResponse updateBalance(String accountIdentifier, BalanceOperationRequest request) {
        if (request.transactionId() == null || request.transactionId().isBlank()) {
            throw new InvalidOperationException("Transaction ID must be provided");
        }
        if (request.amount() == null || request.amount().compareTo(BigDecimal.ZERO) <= 0) {
            throw new InvalidOperationException("Amount must be greater than zero");
        }

        String operation = request.operationType() != null
                ? request.operationType().trim().toUpperCase(Locale.ROOT)
                : "";
        if (!"DEBIT".equals(operation) && !"CREDIT".equals(operation)) {
            throw new InvalidOperationException("Unsupported operation type: " + request.operationType());
        }

        Account account = findAccountForUpdate(accountIdentifier);
        String txId = request.transactionId().trim();

        // Idempotent replay protection under PESSIMISTIC_WRITE lock
        if (transactionRepository.existsByTransactionIdAndAccountIdAndOperationType(txId, account.getId(), operation)) {
            log.info("Idempotent balance operation replay ignored: txnId={} accountId={} op={}",
                    txId, account.getId(), operation);
            return new BalanceResponse(
                    account.getId(),
                    account.getAccountNumber(),
                    account.getCurrency(),
                    account.getBalance(),
                    account.getUpdatedAt()
            );
        }

        if (!"ACTIVE".equalsIgnoreCase(account.getStatus())) {
            throw new InvalidOperationException("Account is not active: " + account.getId());
        }

        BigDecimal previousBalance = account.getBalance();
        BigDecimal updatedBalance;

        switch (operation) {
            case "DEBIT" -> {
                if (previousBalance.compareTo(request.amount()) < 0) {
                    throw new InsufficientBalanceException(
                            "Insufficient balance in account " + account.getId()
                    );
                }
                updatedBalance = previousBalance.subtract(request.amount());
            }
            case "CREDIT" -> updatedBalance = previousBalance.add(request.amount());
            default -> throw new InvalidOperationException("Unsupported operation type: " + request.operationType());
        }

        account.setBalance(updatedBalance);
        Account saved = accountRepository.save(account);
        accountRepository.flush();

        recordLedgerEntry(
                txId,
                saved.getId(),
                request.amount(),
                operation,
                request.description(),
                request.counterpartyAccountId(),
                updatedBalance
        );

        publishBalanceUpdated(saved, previousBalance, updatedBalance, request.amount(), operation, txId, request.counterpartyAccountId());

        return new BalanceResponse(
                saved.getId(),
                saved.getAccountNumber(),
                saved.getCurrency(),
                saved.getBalance(),
                saved.getUpdatedAt()
        );
    }

    @Override
    @Transactional
    public TransferResponse transfer(TransferRequest request) {
        if (request.fromAccountId() == null || request.fromAccountId().isBlank()
                || request.toAccountId() == null || request.toAccountId().isBlank()) {
            throw new InvalidOperationException("Source and destination accounts must be provided");
        }
        if (request.amount() == null || request.amount().compareTo(BigDecimal.ZERO) <= 0) {
            throw new InvalidOperationException("Transfer amount must be greater than zero");
        }

        // Resolve canonical account IDs first so mixed ID / accountNumber references
        // cannot bypass self-transfer check or invert lock ordering.
        Account resolvedFrom = findAccountByIdOrNumber(request.fromAccountId());
        Account resolvedTo = findAccountByIdOrNumber(request.toAccountId());
        if (resolvedFrom.getId().equals(resolvedTo.getId())) {
            throw new InvalidOperationException("Source and destination accounts cannot be the same");
        }

        Account fromAccount;
        Account toAccount;
        if (resolvedFrom.getId().compareTo(resolvedTo.getId()) < 0) {
            fromAccount = findAccountForUpdate(resolvedFrom.getId());
            toAccount = findAccountForUpdate(resolvedTo.getId());
        } else {
            toAccount = findAccountForUpdate(resolvedTo.getId());
            fromAccount = findAccountForUpdate(resolvedFrom.getId());
        }

        if (!"ACTIVE".equalsIgnoreCase(fromAccount.getStatus())) {
            throw new InvalidOperationException("Sender account is not active: " + fromAccount.getId());
        }
        if (!"ACTIVE".equalsIgnoreCase(toAccount.getStatus())) {
            throw new InvalidOperationException("Recipient account is not active: " + toAccount.getId());
        }
        String fromCurrency = fromAccount.getCurrency() != null ? fromAccount.getCurrency() : "INR";
        String toCurrency = toAccount.getCurrency() != null ? toAccount.getCurrency() : "INR";
        if (!fromCurrency.equalsIgnoreCase(toCurrency)) {
            throw new InvalidOperationException(
                    "Currency mismatch between accounts (" + fromCurrency + " vs " + toCurrency + ")"
            );
        }

        BigDecimal senderBalance = fromAccount.getBalance();
        if (senderBalance.compareTo(request.amount()) < 0) {
            throw new InsufficientBalanceException(
                    "Insufficient balance in account " + fromAccount.getId() +
                    ". Current balance: " + senderBalance + ", transfer requested: " + request.amount()
            );
        }

        BigDecimal senderNewBalance = senderBalance.subtract(request.amount());
        BigDecimal recipientPreviousBalance = toAccount.getBalance();
        BigDecimal recipientNewBalance = recipientPreviousBalance.add(request.amount());

        fromAccount.setBalance(senderNewBalance);
        toAccount.setBalance(recipientNewBalance);

        accountRepository.save(fromAccount);
        accountRepository.save(toAccount);
        accountRepository.flush();

        String txnId = "txn-" + UUID.randomUUID().toString().substring(0, 8);
        String desc = request.description() != null && !request.description().isBlank()
                ? request.description()
                : "Transfer from " + fromAccount.getAccountNumber() + " to " + toAccount.getAccountNumber();

        recordLedgerEntry(txnId, fromAccount.getId(), request.amount(), "DEBIT", desc, toAccount.getId(), senderNewBalance);
        recordLedgerEntry(txnId, toAccount.getId(), request.amount(), "CREDIT", desc, fromAccount.getId(), recipientNewBalance);

        publishBalanceUpdated(fromAccount, senderBalance, senderNewBalance, request.amount(), "DEBIT", txnId, toAccount.getId());
        publishBalanceUpdated(toAccount, recipientPreviousBalance, recipientNewBalance, request.amount(), "CREDIT", txnId, fromAccount.getId());

        return new TransferResponse(
                txnId,
                fromAccount.getId(),
                toAccount.getId(),
                request.amount(),
                senderNewBalance,
                "COMPLETED",
                Instant.now()
        );
    }

    @Override
    @Transactional(readOnly = true)
    public Page<AccountTransactionResponse> getTransactions(String accountIdentifier, Pageable pageable) {
        Account account = findAccountByIdOrNumber(accountIdentifier);
        return transactionRepository.findByAccountIdOrderByCreatedAtDesc(account.getId(), pageable)
                .map(this::toTransactionResponse);
    }

    private Account findAccountByIdOrNumber(String identifier) {
        String trimmed = identifier == null ? "" : identifier.trim();
        if (trimmed.isEmpty()) {
            throw new AccountNotFoundException("Account identifier must not be blank");
        }
        return accountRepository.findById(trimmed)
                .or(() -> accountRepository.findByAccountNumber(trimmed))
                .orElseThrow(() -> new AccountNotFoundException("Account not found: " + trimmed));
    }

    private Account findAccountForUpdate(String identifier) {
        String trimmed = identifier == null ? "" : identifier.trim();
        if (trimmed.isEmpty()) {
            throw new AccountNotFoundException("Account identifier must not be blank");
        }
        Optional<Account> byId = accountRepository.findByIdForUpdate(trimmed);
        if (byId.isPresent()) {
            return byId.get();
        }
        return accountRepository.findByAccountNumberForUpdate(trimmed)
                .orElseThrow(() -> new AccountNotFoundException("Account not found: " + trimmed));
    }

    private void recordLedgerEntry(
            String transactionId,
            String accountId,
            BigDecimal amount,
            String operationType,
            String description,
            String counterpartyAccount,
            BigDecimal balanceAfter
    ) {
        AccountTransaction entry = new AccountTransaction();
        entry.setTransactionId(transactionId);
        entry.setAccountId(accountId);
        entry.setAmount(amount);
        entry.setOperationType(operationType);
        entry.setDescription(description);
        entry.setCounterpartyAccount(counterpartyAccount);
        entry.setBalanceAfter(balanceAfter);
        transactionRepository.save(entry);
    }

    private void publishAccountCreated(Account account) {
        try {
            AccountCreatedEvent event = new AccountCreatedEvent(
                    "evt-" + UUID.randomUUID().toString().substring(0, 8),
                    account.getId(),
                    account.getAccountNumber(),
                    account.getCustomerId(),
                    account.getCustomerName(),
                    account.getEmail(),
                    account.getPhoneNumber(),
                    account.getCurrency(),
                    account.getBalance(),
                    Instant.now()
            );
            kafkaTemplate.send(ACCOUNT_EVENTS_TOPIC, account.getId(), event);
        } catch (Exception ex) {
            log.warn("Failed to publish AccountCreatedEvent for account {}: {}", account.getId(), ex.getMessage());
        }
    }

    private void publishBalanceUpdated(
            Account account,
            BigDecimal previousBalance,
            BigDecimal newBalance,
            BigDecimal amount,
            String operationType,
            String transactionId,
            String counterpartyAccountId
    ) {
        try {
            BalanceUpdatedEvent event = new BalanceUpdatedEvent(
                    "evt-" + UUID.randomUUID().toString().substring(0, 8),
                    transactionId,
                    account.getId(),
                    operationType,
                    amount,
                    previousBalance,
                    newBalance,
                    counterpartyAccountId,
                    Instant.now()
            );
            kafkaTemplate.send(BALANCE_UPDATES_TOPIC, account.getId(), event);
        } catch (Exception ex) {
            log.warn("Failed to publish BalanceUpdatedEvent for account {}: {}", account.getId(), ex.getMessage());
        }
    }

    private String generateUniqueAccountNumber() {
        String candidate;
        do {
            long number = ThreadLocalRandom.current().nextLong(1_000_000_000L, 10_000_000_000L);
            candidate = String.valueOf(number);
        } while (accountRepository.existsByAccountNumber(candidate));
        return candidate;
    }

    private AccountResponse toAccountResponse(Account account) {
        return new AccountResponse(
                account.getId(),
                account.getAccountNumber(),
                account.getCustomerId(),
                account.getCustomerName(),
                account.getEmail(),
                account.getPhoneNumber(),
                account.getCurrency(),
                account.getBalance(),
                account.getStatus(),
                account.getCreatedAt(),
                account.getUpdatedAt()
        );
    }

    private AccountTransactionResponse toTransactionResponse(AccountTransaction tx) {
        return new AccountTransactionResponse(
                tx.getId(),
                tx.getTransactionId(),
                tx.getAccountId(),
                tx.getAmount(),
                tx.getOperationType(),
                tx.getDescription(),
                tx.getCounterpartyAccount(),
                tx.getBalanceAfter(),
                tx.getCreatedAt()
        );
    }
}