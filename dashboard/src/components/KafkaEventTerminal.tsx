"use client";

import React, { useMemo, useState } from "react";
import { Pause, Play, Search, Terminal, Trash2 } from "lucide-react";
import type { KafkaEventLog, KafkaTopic } from "@/types/bankflow";

interface KafkaEventTerminalProps {
  events: KafkaEventLog[];
  onClear: () => void;
}

const TOPICS: Array<"ALL" | KafkaTopic> = [
  "ALL",
  "txn-events",
  "txn-approved",
  "fraud-alerts",
  "txn-rejected",
  "account-events",
  "balance-updates",
];

function topicColor(topic: KafkaTopic): string {
  switch (topic) {
    case "txn-events":
      return "text-cyan-400";
    case "txn-approved":
      return "text-emerald-400";
    case "fraud-alerts":
    case "txn-rejected":
      return "text-rose-400";
    case "account-events":
      return "text-amber-400";
    case "balance-updates":
      return "text-violet-400";
    default:
      return "text-slate-300";
  }
}

export function KafkaEventTerminal({
  events,
  onClear,
}: KafkaEventTerminalProps) {
  const [topicFilter, setTopicFilter] = useState<"ALL" | KafkaTopic>("ALL");
  const [query, setQuery] = useState("");
  const [paused, setPaused] = useState(false);

  const displayed = useMemo(() => {
    const base = paused ? events.slice(0, 50) : events;
    return base.filter((ev) => {
      if (topicFilter !== "ALL" && ev.topic !== topicFilter) return false;
      if (query.trim()) {
        const q = query.toLowerCase();
        return (
          ev.key.toLowerCase().includes(q) ||
          ev.eventType.toLowerCase().includes(q) ||
          JSON.stringify(ev.payload).toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [events, topicFilter, query, paused]);

  return (
    <div className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Terminal className="h-4 w-4 text-indigo-600" />
          <h2 className="text-sm font-semibold text-slate-900">
            Kafka Event Terminal
          </h2>
          <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-medium text-slate-600">
            {displayed.length} events
          </span>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter key or payload..."
              className="w-40 rounded-lg border border-slate-200 bg-slate-50 pl-8 pr-2.5 py-1 font-mono text-xs text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
            />
          </div>
          <button
            type="button"
            onClick={() => setPaused((p) => !p)}
            className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
          >
            {paused ? (
              <>
                <Play className="h-3 w-3 text-emerald-600" /> Resume
              </>
            ) : (
              <>
                <Pause className="h-3 w-3 text-amber-600" /> Pause
              </>
            )}
          </button>
          <button
            type="button"
            onClick={onClear}
            className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-rose-50 hover:text-rose-700"
          >
            <Trash2 className="h-3 w-3" /> Clear
          </button>
        </div>
      </div>

      {/* Topic Filter Pills */}
      <div className="mb-3 flex flex-wrap gap-1.5">
        {TOPICS.map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTopicFilter(t)}
            className={`rounded-md border px-2 py-0.5 font-mono text-[11px] transition ${
              topicFilter === t
                ? "border-indigo-200 bg-indigo-50 font-semibold text-indigo-700"
                : "border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100"
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      {/* Terminal Stream */}
      <div className="h-72 overflow-y-auto rounded-xl border border-slate-800 bg-slate-950 p-3 font-mono text-[11px] leading-relaxed text-slate-200">
        {displayed.length === 0 ? (
          <div className="flex h-full items-center justify-center text-slate-500">
            Waiting for Kafka events on KRaft broker...
          </div>
        ) : (
          displayed.map((ev) => (
            <div
              key={ev.id}
              className="mb-2 border-b border-slate-800/80 pb-2 last:mb-0 last:border-0"
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-slate-500">
                  [{new Date(ev.timestamp).toLocaleTimeString()}]
                </span>
                <span className={`font-semibold ${topicColor(ev.topic)}`}>
                  {ev.topic}
                </span>
                <span className="text-slate-500">
                  p{ev.partition}:off{ev.offset}
                </span>
                <span className="rounded bg-slate-900 px-1.5 py-0.5 text-slate-300">
                  key={ev.key}
                </span>
                <span className="text-slate-400">{ev.eventType}</span>
              </div>
              <pre className="mt-1 overflow-x-auto text-[10px] text-slate-400">
                {JSON.stringify(ev.payload)}
              </pre>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
