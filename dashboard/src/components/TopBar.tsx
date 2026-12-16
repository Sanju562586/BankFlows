"use client";

import React from "react";
import {
  Activity,
  AlertTriangle,
  KeyRound,
  LogOut,
  Play,
  Radio,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import type { AuthUser, DashboardMode, TokenResponse } from "@/types/bankflow";

interface TopBarProps {
  mode: DashboardMode;
  onModeChange: (mode: DashboardMode) => void;
  autoRefresh: boolean;
  onToggleAutoRefresh: () => void;
  onRefreshNow: () => void;
  isLoading: boolean;
  lastSyncedAt: string | null;
  backendError: string | null;
  tokenInfo: TokenResponse | null;
  hasToken: boolean;
  onAuthenticate: () => void;
  user?: AuthUser | null;
  onLogout?: () => void;
}

export function TopBar({
  mode,
  onModeChange,
  autoRefresh,
  onToggleAutoRefresh,
  onRefreshNow,
  isLoading,
  lastSyncedAt,
  backendError,
  tokenInfo,
  hasToken,
  onAuthenticate,
  user,
  onLogout,
}: TopBarProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-md">
      <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-4 px-4 py-3 sm:px-6">
        {/* Brand */}
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900 shadow-sm">
            <Activity className="h-5 w-5 text-white" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-bold tracking-tight text-slate-900">
                BankFlow
              </h1>
              <span className="rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700">
                Admin Control Plane
              </span>
            </div>
            <p className="text-xs text-slate-500">
              {user ? `Signed in as ${user.fullName}` : "Event-Driven Saga Payments · Hybrid XGBoost + Groq Fraud Engine"}
            </p>
          </div>
        </div>

        {/* Controls */}
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Mode Switcher */}
          <div className="flex items-center rounded-xl border border-slate-200 bg-slate-50 p-1">
            <button
              type="button"
              onClick={() => onModeChange("live")}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                mode === "live"
                  ? "bg-white text-emerald-700 shadow-sm ring-1 ring-emerald-200"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              <Radio className="h-3.5 w-3.5" />
              Live Backend
            </button>
            <button
              type="button"
              onClick={() => onModeChange("demo")}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                mode === "demo"
                  ? "bg-white text-amber-700 shadow-sm ring-1 ring-amber-200"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              <Play className="h-3.5 w-3.5" />
              Demo Simulator
            </button>
          </div>

          {/* Auth Status (Live Mode) */}
          {mode === "live" && (
            <button
              type="button"
              onClick={onAuthenticate}
              title="Issue / Refresh Gateway JWT Token"
              className={`flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition ${
                hasToken
                  ? "border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100"
                  : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              {hasToken ? (
                <ShieldCheck className="h-3.5 w-3.5 text-indigo-600" />
              ) : (
                <KeyRound className="h-3.5 w-3.5 text-slate-400" />
              )}
              {hasToken
                ? `JWT: ${tokenInfo?.subject || "Active"}`
                : "Connect JWT"}
            </button>
          )}

          {/* Auto Refresh & Sync */}
          {mode === "live" && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onToggleAutoRefresh}
                className={`rounded-xl border px-2.5 py-1.5 text-xs font-medium transition ${
                  autoRefresh
                    ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                    : "border-slate-200 bg-white text-slate-500"
                }`}
              >
                {autoRefresh ? "Polling: 4s" : "Polling: Off"}
              </button>
              <button
                type="button"
                onClick={onRefreshNow}
                disabled={isLoading}
                className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 shadow-sm transition hover:bg-slate-50 disabled:opacity-50"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${isLoading ? "animate-spin" : ""}`}
                />
                Sync
              </button>
            </div>
          )}

          {lastSyncedAt && mode === "live" && (
            <span className="hidden text-[11px] text-slate-400 xl:inline">
              Synced {new Date(lastSyncedAt).toLocaleTimeString()}
            </span>
          )}

          {onLogout && (
            <button
              type="button"
              onClick={onLogout}
              className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-sm transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign Out
            </button>
          )}
        </div>
      </div>

      {/* Offline Banner in Live Mode */}
      {mode === "live" && backendError && (
        <div className="border-t border-amber-200 bg-amber-50 px-4 py-2 sm:px-6">
          <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 text-amber-800">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
              <span>{backendError}</span>
            </div>
            <button
              type="button"
              onClick={() => onModeChange("demo")}
              className="rounded-lg bg-amber-100 px-2.5 py-1 font-semibold text-amber-900 transition hover:bg-amber-200"
            >
              Switch to Demo Simulator
            </button>
          </div>
        </div>
      )}
    </header>
  );
}
