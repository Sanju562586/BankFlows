"use client";

import React from "react";
import { AuthPortal } from "@/components/AuthPortal";
import { CustomerDashboard } from "@/components/CustomerDashboard";
import { FraudDetectionRadar } from "@/components/FraudDetectionRadar";
import { KafkaEventTerminal } from "@/components/KafkaEventTerminal";
import { MicroserviceTopology } from "@/components/MicroserviceTopology";
import { NotificationFeed } from "@/components/NotificationFeed";
import { SagaStepper } from "@/components/SagaStepper";
import { SystemOverview } from "@/components/SystemOverview";
import { TopBar } from "@/components/TopBar";
import { TransactionMonitor } from "@/components/TransactionMonitor";
import { useBankFlowData } from "@/hooks/useBankFlowData";

export default function DashboardPage() {
  const {
    mode,
    setMode,
    autoRefresh,
    setAutoRefresh,
    isLoading,
    lastSyncedAt,
    backendError,
    tokenInfo,
    token,
    currentUser,
    authReady,
    login,
    register,
    verifyOtp,
    resendOtp,
    logout,
    authenticate,
    refreshNow,
    accounts,
    payments,
    evaluations,
    alerts,
    notifications,
    kafkaEvents,
    services,
    selectedTxId,
    setSelectedTxId,
    selectedTransaction,
    initiatePayment,
    createAccount,
    evaluateFraud,
    sendTestNotification,
    clearKafkaEvents,
  } = useBankFlowData();

  if (!authReady) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f8fafc] text-sm text-slate-500">
        Loading BankFlow...
      </div>
    );
  }

  if (!currentUser) {
    return (
      <AuthPortal
        mode={mode}
        onModeChange={setMode}
        onLogin={login}
        onRegister={register}
        onVerifyOtp={verifyOtp}
        onResendOtp={resendOtp}
      />
    );
  }

  if (currentUser.role === "ROLE_CUSTOMER") {
    return (
      <CustomerDashboard
        user={currentUser}
        mode={mode}
        onModeChange={setMode}
        onLogout={logout}
        onRefreshNow={refreshNow}
        isLoading={isLoading}
        backendError={backendError}
        accounts={accounts}
        payments={payments}
        notifications={notifications}
        onInitiatePayment={initiatePayment}
      />
    );
  }

  // Admin Control Plane
  return (
    <div className="min-h-screen bg-[#f8fafc] text-slate-900">
      <TopBar
        mode={mode}
        onModeChange={setMode}
        autoRefresh={autoRefresh}
        onToggleAutoRefresh={() => setAutoRefresh(!autoRefresh)}
        onRefreshNow={refreshNow}
        isLoading={isLoading}
        lastSyncedAt={lastSyncedAt}
        backendError={backendError}
        tokenInfo={tokenInfo}
        hasToken={Boolean(token)}
        onAuthenticate={() => authenticate(currentUser.username, currentUser.role)}
        user={currentUser}
        onLogout={logout}
      />

      <main className="mx-auto max-w-[1600px] space-y-5 px-4 py-5 sm:px-6">
        <SystemOverview
          services={services}
          accounts={accounts}
          payments={payments}
          alerts={alerts}
          kafkaEvents={kafkaEvents}
          notifications={notifications}
        />

        <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
          <div className="xl:col-span-7">
            <MicroserviceTopology services={services} />
          </div>
          <div className="xl:col-span-5">
            <FraudDetectionRadar
              evaluations={evaluations}
              alerts={alerts}
              onEvaluateFraud={evaluateFraud}
            />
          </div>
        </div>

        <SagaStepper transaction={selectedTransaction} />

        <TransactionMonitor
          accounts={accounts}
          payments={payments}
          selectedTxId={selectedTxId}
          onSelectTx={setSelectedTxId}
          onInitiatePayment={initiatePayment}
          onCreateAccount={createAccount}
        />

        <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
          <div className="xl:col-span-7">
            <KafkaEventTerminal
              events={kafkaEvents}
              onClear={clearKafkaEvents}
            />
          </div>
          <div className="xl:col-span-5">
            <NotificationFeed
              notifications={notifications}
              onSendTest={sendTestNotification}
            />
          </div>
        </div>
      </main>
    </div>
  );
}
