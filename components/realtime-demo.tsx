"use client";

import { Mic, MicOff, Phone, PhoneOff } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useRealtime } from "@/hooks/use-realtime";

const MODEL_OPTIONS = [
  {
    value: "google:models/gemini-3.1-flash-live-preview",
    provider: "google" as const,
    model: "models/gemini-3.1-flash-live-preview",
    label: "Google — models/gemini-3.1-flash-live-preview",
  },
  {
    value: "openai:gpt-realtime",
    provider: "openai" as const,
    model: "gpt-realtime",
    label: "OpenAI — gpt-realtime",
  },
];

const STATUS_COLORS: Record<string, string> = {
  disconnected: "bg-zinc-400",
  connecting: "bg-yellow-400",
  connected: "bg-green-500",
  error: "bg-red-500",
};

export const RealtimeDemo = () => {
  const [selectedModel, setSelectedModel] = useState(MODEL_OPTIONS[0].value);
  const activeOption =
    MODEL_OPTIONS.find((o) => o.value === selectedModel) ?? MODEL_OPTIONS[0];

  const {
    status,
    transcript,
    error,
    isMicActive,
    connect,
    disconnect,
    startMic,
    stopMic,
  } = useRealtime({
    provider: activeOption.provider,
    model: activeOption.model,
    instructions: "You are a helpful assistant. Keep your responses concise.",
  });

  const isConnected = status === "connected";
  const isConnecting = status === "connecting";

  return (
    <div className="flex w-full max-w-2xl flex-col gap-6">
      <Select
        disabled={isConnected || isConnecting}
        onValueChange={setSelectedModel}
        value={selectedModel}
      >
        <SelectTrigger className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {MODEL_OPTIONS.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className={`h-3 w-3 rounded-full ${STATUS_COLORS[status]}`} />
          <span className="font-medium text-sm capitalize">{status}</span>
        </div>

        {isConnected ? (
          <Button onClick={disconnect} size="sm" variant="destructive">
            <PhoneOff className="mr-2 h-4 w-4" />
            Disconnect
          </Button>
        ) : (
          <Button disabled={isConnecting} onClick={connect} size="sm">
            <Phone className="mr-2 h-4 w-4" />
            {isConnecting ? "Connecting..." : "Connect"}
          </Button>
        )}
      </div>

      {error && (
        <div className="rounded-md bg-red-50 p-3 text-red-800 text-sm dark:bg-red-950 dark:text-red-200">
          {error}
        </div>
      )}

      {isConnected && (
        <div className="flex justify-center">
          <Button
            className="h-16 w-16 rounded-full"
            onClick={isMicActive ? stopMic : () => startMic()}
            size="lg"
            variant={isMicActive ? "destructive" : "default"}
          >
            {isMicActive ? (
              <MicOff className="h-6 w-6" />
            ) : (
              <Mic className="h-6 w-6" />
            )}
          </Button>
        </div>
      )}

      <div className="flex flex-col gap-2">
        <h3 className="font-medium text-sm text-zinc-500 dark:text-zinc-400">
          Transcript
        </h3>
        <div className="min-h-[120px] rounded-md border border-zinc-200 bg-zinc-50 p-4 text-sm dark:border-zinc-800 dark:bg-zinc-900">
          {transcript || (
            <span className="text-zinc-400 dark:text-zinc-600">
              {isConnected
                ? "Start speaking to see the transcript..."
                : "Connect to begin a conversation"}
            </span>
          )}
        </div>
      </div>
    </div>
  );
};
