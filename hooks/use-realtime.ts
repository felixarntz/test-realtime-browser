"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createAudioPlayer, createMicCapture } from "@/lib/realtime/audio";
import { GoogleWebSocket } from "@/lib/realtime/google-websocket";
import { OpenAIWebSocket } from "@/lib/realtime/openai-websocket";
import { executeToolCall, TOOLS } from "@/lib/realtime/tools";

type ConnectionState = "disconnected" | "connecting" | "connected" | "error";
type ProviderId = "openai" | "google" | "xai";

interface RealtimeOpts {
  instructions?: string;
  model?: string;
  provider?: ProviderId;
  voice?: string;
}

const handleGoogleServerContent = (
  // biome-ignore lint/suspicious/noExplicitAny: exploring, no strict event types yet
  serverContent: any,
  audioPlayer: ReturnType<typeof createAudioPlayer> | null,
  onTranscript: (updater: (prev: string) => string) => void
) => {
  if (serverContent.interrupted) {
    console.log("[useRealtime] interrupted, stopping playback");
    audioPlayer?.stop();
    return;
  }

  if (serverContent.modelTurn?.parts) {
    for (const part of serverContent.modelTurn.parts) {
      if (part.inlineData?.data) {
        audioPlayer?.play({ base64: part.inlineData.data });
      }
      if (part.text) {
        onTranscript((prev) => prev + part.text);
      }
    }
  }

  if (serverContent.outputTranscription?.text) {
    onTranscript((prev) => prev + serverContent.outputTranscription.text);
  }

  if (serverContent.turnComplete) {
    console.log("[useRealtime] turn complete");
  }
};

export const useRealtime = (opts: RealtimeOpts) => {
  const [status, setStatus] = useState<ConnectionState>("disconnected");
  const [transcript, setTranscript] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isMicActive, setIsMicActive] = useState(false);

  const provider = opts.provider ?? "openai";
  const inputSampleRate = provider === "google" ? 16_000 : 24_000;
  const outputSampleRate = 24_000;

  const optsRef = useRef(opts);
  optsRef.current = opts;

  const providerRef = useRef(provider);
  providerRef.current = provider;

  const inputSampleRateRef = useRef(inputSampleRate);
  inputSampleRateRef.current = inputSampleRate;

  const wsRef = useRef<OpenAIWebSocket | GoogleWebSocket | null>(null);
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

  const setupOpenAI = useCallback(
    (args: { session: { token: string; model: string } }) => {
      const ws = new OpenAIWebSocket();
      wsRef.current = ws;
      const currentOpts = optsRef.current;

      ws.onOpen = () => {
        console.log("[useRealtime] onOpen, sending session.update");
        setStatus("connected");

        ws.send({
          type: "session.update",
          session: {
            modalities: ["text", "audio"],
            instructions:
              currentOpts.instructions ?? "You are a helpful assistant.",
            voice: currentOpts.voice ?? "verse",
            input_audio_format: "pcm16",
            output_audio_format: "pcm16",
            input_audio_transcription: { model: "gpt-4o-mini-transcribe" },
            turn_detection: {
              type: "server_vad",
              threshold: 0.8,
              silence_duration_ms: 1000,
            },
            tools: TOOLS.map((t) => ({ type: "function", ...t })),
            tool_choice: "auto",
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
          case "response.output_item.done": {
            const item = data.item;
            if (item?.type === "function_call") {
              console.log(
                "[useRealtime] OpenAI tool call:",
                item.name,
                item.arguments
              );
              const args = JSON.parse(item.arguments);
              setTranscript(
                (prev) =>
                  `${prev}\n[Tool call: ${item.name}(${JSON.stringify(args)})]\n`
              );
              const result = executeToolCall({ name: item.name, args });
              setTranscript((prev) => `${prev}[Tool result: ${result}]\n`);
              ws.send({
                type: "conversation.item.create",
                item: {
                  type: "function_call_output",
                  call_id: item.call_id,
                  output: result,
                },
              });
              ws.send({ type: "response.create" });
            }
            break;
          }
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

      ws.connect({ model: args.session.model, token: args.session.token });
    },
    []
  );

  const setupGoogle = useCallback(
    (args: { session: { token: string; model: string } }) => {
      const ws = new GoogleWebSocket();
      wsRef.current = ws;
      const currentOpts = optsRef.current;

      ws.onOpen = () => {
        console.log("[useRealtime] onOpen (Google setup complete)");
        setStatus("connected");
      };

      // biome-ignore lint/suspicious/noExplicitAny: exploring, no strict event types yet
      ws.onMessage = (data: any) => {
        if (data.toolCall) {
          console.log("[useRealtime] Google tool call:", data.toolCall);
          const functionResponses = data.toolCall.functionCalls.map(
            // biome-ignore lint/suspicious/noExplicitAny: exploring, no strict event types yet
            (fc: any) => {
              const args = fc.args ?? {};
              setTranscript(
                (prev) =>
                  `${prev}\n[Tool call: ${fc.name}(${JSON.stringify(args)})]\n`
              );
              const result = executeToolCall({ name: fc.name, args });
              setTranscript((prev) => `${prev}[Tool result: ${result}]\n`);
              return {
                id: fc.id,
                name: fc.name,
                response: JSON.parse(result),
              };
            }
          );
          ws.send({ toolResponse: { functionResponses } });
          return;
        }

        if (data.toolCallCancellation) {
          console.log(
            "[useRealtime] Google tool call cancelled:",
            data.toolCallCancellation.ids
          );
          return;
        }

        const serverContent = data.serverContent;
        if (serverContent) {
          handleGoogleServerContent(
            serverContent,
            audioPlayerRef.current,
            setTranscript
          );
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

      const setup = {
        model: args.session.model,
        generationConfig: {
          responseModalities: ["AUDIO"],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: {
                voiceName: currentOpts.voice ?? "Puck",
              },
            },
          },
        },
        systemInstruction: {
          parts: [
            {
              text: currentOpts.instructions ?? "You are a helpful assistant.",
            },
          ],
        },
        tools: [
          {
            functionDeclarations: TOOLS.map((t) => ({
              name: t.name,
              description: t.description,
              parameters: t.parameters,
            })),
          },
        ],
      };

      ws.connect({ token: args.session.token, setup });
    },
    []
  );

  const connect = useCallback(async () => {
    const currentProvider = providerRef.current;
    const currentOpts = optsRef.current;
    console.log("[useRealtime] connect", {
      provider: currentProvider,
      model: currentOpts.model,
      voice: currentOpts.voice,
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
          providerId: currentProvider,
          model: currentOpts.model,
          voice: currentOpts.voice,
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
        token: session.token,
      });

      audioPlayerRef.current = createAudioPlayer({
        sampleRate: outputSampleRate,
      });

      if (currentProvider === "google") {
        setupGoogle({ session });
      } else {
        setupOpenAI({ session });
      }
    } catch (err) {
      console.error("[useRealtime] connect failed:", err);
      const message = err instanceof Error ? err.message : "Connection failed";
      setError(message);
      setStatus("error");
    }
  }, [disconnect, setupGoogle, setupOpenAI]);

  const startMic = useCallback(async (micOpts?: { deviceId?: string }) => {
    if (micRef.current) {
      return;
    }

    console.log("[useRealtime] startMic");
    const capture = createMicCapture({
      sampleRate: inputSampleRateRef.current,
      deviceId: micOpts?.deviceId,
    });

    capture.onData((dataOpts) => {
      if (providerRef.current === "google") {
        wsRef.current?.send({
          realtimeInput: {
            audio: {
              data: dataOpts.base64,
              mimeType: `audio/pcm;rate=${inputSampleRateRef.current}`,
            },
          },
        });
      } else {
        wsRef.current?.send({
          type: "input_audio_buffer.append",
          audio: dataOpts.base64,
        });
      }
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

    if (providerRef.current !== "google") {
      const ws = wsRef.current;
      if (ws) {
        ws.send({ type: "input_audio_buffer.commit" });
        ws.send({ type: "response.create" });
      }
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
