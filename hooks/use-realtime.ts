"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createAudioPlayer, createMicCapture } from "@/lib/realtime/audio";
import { OpenAIWebSocket } from "@/lib/realtime/openai-websocket";

type ConnectionState = "disconnected" | "connecting" | "connected" | "error";

export const useRealtime = (opts: {
  model?: string;
  voice?: string;
  instructions?: string;
}) => {
  const [status, setStatus] = useState<ConnectionState>("disconnected");
  const [transcript, setTranscript] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isMicActive, setIsMicActive] = useState(false);

  const wsRef = useRef<OpenAIWebSocket | null>(null);
  const audioPlayerRef = useRef<ReturnType<typeof createAudioPlayer> | null>(
    null
  );
  const micRef = useRef<ReturnType<typeof createMicCapture> | null>(null);

  const disconnect = useCallback(() => {
    console.log("[useRealtime] disconnect");
    micRef.current?.stop();
    micRef.current = null;
    setIsMicActive(false);

    audioPlayerRef.current?.stop();
    audioPlayerRef.current = null;

    wsRef.current?.close();
    wsRef.current = null;

    setStatus("disconnected");
  }, []);

  const connect = useCallback(async () => {
    console.log("[useRealtime] connect", {
      model: opts.model,
      voice: opts.voice,
    });
    disconnect();
    setError(null);
    setTranscript("");
    setStatus("connecting");

    try {
      console.log("[useRealtime] fetching ephemeral token...");
      const response = await fetch("/api/realtime/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: opts.model,
          voice: opts.voice,
        }),
      });

      if (!response.ok) {
        const data = (await response.json()) as { error?: string };
        throw new Error(data.error ?? `HTTP ${response.status}`);
      }

      const session = (await response.json()) as {
        token: string;
        model: string;
      };
      console.log("[useRealtime] got session:", {
        model: session.model,
        tokenPrefix: session.token?.slice(0, 10),
      });

      const ws = new OpenAIWebSocket();
      wsRef.current = ws;
      audioPlayerRef.current = createAudioPlayer();

      ws.onOpen = () => {
        console.log("[useRealtime] onOpen, sending session.update");
        setStatus("connected");

        ws.send({
          type: "session.update",
          session: {
            modalities: ["text", "audio"],
            instructions: opts.instructions ?? "You are a helpful assistant.",
            voice: opts.voice ?? "verse",
            input_audio_format: "pcm16",
            output_audio_format: "pcm16",
            input_audio_transcription: { model: "gpt-4o-mini-transcribe" },
            turn_detection: {
              type: "server_vad",
              threshold: 0.8,
              silence_duration_ms: 1000,
            },
          },
        });
      };

      // biome-ignore lint/suspicious/noExplicitAny: exploring, no strict event types yet
      ws.onMessage = (data: any) => {
        switch (data.type) {
          case "response.audio.delta":
            audioPlayerRef.current?.play({ base64: data.delta });
            break;
          case "response.audio_transcript.delta":
            setTranscript((prev) => prev + data.delta);
            break;
          case "response.audio_transcript.done":
            setTranscript(data.transcript);
            break;
          case "input_audio_buffer.speech_started":
            console.log("[useRealtime] speech started, stopping playback");
            audioPlayerRef.current?.stop();
            break;
          case "error":
            console.error("[useRealtime] error:", data.error);
            setError(data.error?.message ?? "Unknown error");
            break;
          default:
            break;
        }
      };

      ws.onError = () => {
        console.error("[useRealtime] WebSocket error");
        setError("WebSocket connection error");
        setStatus("error");
      };

      ws.onClose = () => {
        console.log("[useRealtime] WebSocket closed");
        setStatus("disconnected");
        wsRef.current = null;
      };

      ws.connect({ model: session.model, token: session.token });
    } catch (err) {
      console.error("[useRealtime] connect failed:", err);
      const message = err instanceof Error ? err.message : "Connection failed";
      setError(message);
      setStatus("error");
    }
  }, [opts.model, opts.voice, opts.instructions, disconnect]);

  const startMic = useCallback(async (micOpts?: { deviceId?: string }) => {
    if (micRef.current) {
      return;
    }

    console.log("[useRealtime] startMic");
    const capture = createMicCapture({ deviceId: micOpts?.deviceId });

    capture.onData((dataOpts) => {
      wsRef.current?.send({
        type: "input_audio_buffer.append",
        audio: dataOpts.base64,
      });
    });

    await capture.start();
    micRef.current = capture;
    setIsMicActive(true);
    console.log("[useRealtime] mic active");
  }, []);

  const stopMic = useCallback(() => {
    if (!micRef.current) {
      return;
    }
    console.log("[useRealtime] stopMic");
    micRef.current.stop();
    micRef.current = null;
    setIsMicActive(false);

    const ws = wsRef.current;
    if (ws) {
      ws.send({ type: "input_audio_buffer.commit" });
      ws.send({ type: "response.create" });
    }
  }, []);

  useEffect(() => {
    return () => {
      disconnect();
    };
  }, [disconnect]);

  return {
    status,
    transcript,
    error,
    isMicActive,
    connect,
    disconnect,
    startMic,
    stopMic,
  };
};
