"use client";

import { Mic, MicOff, Phone, PhoneOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useRealtime } from "@/hooks/use-realtime";

const STATUS_COLORS: Record<string, string> = {
  disconnected: "bg-zinc-400",
  connecting: "bg-yellow-400",
  connected: "bg-green-500",
  error: "bg-red-500",
};

export const RealtimeDemo = () => {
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
    provider: "google",
    model: "models/gemini-3.1-flash-live-preview",
    instructions: "You are a helpful assistant. Keep your responses concise.",
  });

  const isConnected = status === "connected";
  const isConnecting = status === "connecting";

  return (
    <div className="flex w-full max-w-2xl flex-col gap-6">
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
