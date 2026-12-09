package com.bankflow.fraud.dto;

public record FraudRuleSignal(
        String ruleCode,
        double weightAdded,
        String detail
) {}
