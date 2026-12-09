package com.bankflow.fraud.controller;

import com.bankflow.fraud.dto.FraudAlertResponse;
import com.bankflow.fraud.dto.FraudEvaluationRequest;
import com.bankflow.fraud.dto.FraudEvaluationResponse;
import com.bankflow.fraud.service.FraudDetectionService;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/fraud")
public class FraudController {

    private final FraudDetectionService fraudDetectionService;

    public FraudController(FraudDetectionService fraudDetectionService) {
        this.fraudDetectionService = fraudDetectionService;
    }

    @PostMapping("/evaluate")
    public ResponseEntity<FraudEvaluationResponse> evaluate(@Valid @RequestBody FraudEvaluationRequest request) {
        return ResponseEntity.ok(fraudDetectionService.evaluateAndPublish(request));
    }

    @GetMapping("/evaluations")
    public ResponseEntity<List<FraudEvaluationResponse>> evaluations() {
        return ResponseEntity.ok(fraudDetectionService.getRecentEvaluations());
    }

    @GetMapping("/alerts")
    public ResponseEntity<List<FraudAlertResponse>> alerts() {
        return ResponseEntity.ok(fraudDetectionService.getRecentAlerts());
    }
}