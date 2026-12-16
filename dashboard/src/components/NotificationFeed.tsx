"use client";

import React, { useState } from "react";
import {
  Bell,
  Mail,
  MessageSquare,
  Send,
  Smartphone,
} from "lucide-react";
import type {
  NotificationChannel,
  NotificationRecord,
  NotificationStatus,
} from "@/types/bankflow";

interface NotificationFeedProps {
  notifications: NotificationRecord[];
  onSendTest: (
    channel?: NotificationChannel,
    message?: string
  ) => Promise<NotificationRecord>;
}

function statusBadge(status: NotificationStatus): string {
  switch (status) {
    case "SENT":
      return "border-emerald-200 bg-emerald-50 text-emerald-700";
    case "RETRYING":
    case "PENDING":
      return "border-amber-200 bg-amber-50 text-amber-700";
    case "FAILED":
      return "border-rose-200 bg-rose-50 text-rose-700";
    default:
      return "border-slate-200 bg-slate-100 text-slate-700";
  }
}

function ChannelIcon({ channel }: { channel: NotificationChannel }) {
  switch (channel) {
    case "SMS":
      return <MessageSquare className="h-3.5 w-3.5 text-indigo-600" />;
    case "EMAIL":
      return <Mail className="h-3.5 w-3.5 text-violet-600" />;
    case "PUSH":
      return <Smartphone className="h-3.5 w-3.5 text-amber-600" />;
  }
}

export function NotificationFeed({
  notifications,
  onSendTest,
}: NotificationFeedProps) {
  const [channel, setChannel] = useState<NotificationChannel>("SMS");
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);

  async function handleTest() {
    setSending(true);
    setSendError(null);
    try {
      await onSendTest(channel);
    } catch (err) {
      setSendError(
        err instanceof Error ? err.message : "Failed to send test notification"
      );
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Bell className="h-4 w-4 text-amber-600" />
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Notification Feed
            </h2>
            <p className="text-xs text-slate-500">
              SMS, Email &amp; Push · Spring Retry (3x backoff)
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <select
            value={channel}
            onChange={(e) =>
              setChannel(e.target.value as NotificationChannel)
            }
            className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-xs text-slate-900 outline-none focus:border-indigo-500"
          >
            <option value="SMS">SMS</option>
            <option value="EMAIL">EMAIL</option>
            <option value="PUSH">PUSH</option>
          </select>
          <button
            type="button"
            onClick={handleTest}
            disabled={sending}
            className="flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100 disabled:opacity-50"
          >
            <Send className="h-3 w-3" />
            {sending ? "Sending..." : "Test"}
          </button>
        </div>
      </div>

      {sendError && (
        <div className="mb-2 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] font-medium text-rose-700">
          {sendError}
        </div>
      )}

      <div className="h-72 space-y-2 overflow-y-auto pr-1">
        {notifications.length === 0 ? (
          <div className="flex h-full items-center justify-center text-xs text-slate-500">
            No notifications dispatched yet.
          </div>
        ) : (
          notifications.map((n) => (
            <div
              key={n.notificationId}
              className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 transition hover:border-slate-300 hover:bg-white"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ChannelIcon channel={n.channel} />
                  <span className="text-xs font-semibold text-slate-900">
                    {n.subject}
                  </span>
                </div>
                <span
                  className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${statusBadge(
                    n.status
                  )}`}
                >
                  {n.status} ({n.attempts}x)
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-600">{n.message}</p>
              <div className="mt-1.5 flex items-center justify-between font-mono text-[10px] text-slate-400">
                <span>
                  {n.channel} → {n.recipient}
                </span>
                <span>{new Date(n.createdAt).toLocaleTimeString()}</span>
              </div>
              {n.lastError && (
                <div className="mt-1 text-[10px] text-rose-600">
                  Error: {n.lastError}
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
