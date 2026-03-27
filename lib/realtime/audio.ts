export const arrayBufferToBase64 = (opts: { buffer: ArrayBuffer }): string => {
  const bytes = new Uint8Array(opts.buffer);
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary);
};

export const base64ToArrayBuffer = (opts: { base64: string }): ArrayBuffer => {
  const binary = atob(opts.base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
};

export const float32ToPcm16 = (opts: {
  samples: Float32Array;
}): ArrayBuffer => {
  const buffer = new ArrayBuffer(opts.samples.length * 2);
  const view = new DataView(buffer);
  for (let i = 0; i < opts.samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, opts.samples[i]));
    view.setInt16(i * 2, clamped * 0x7f_ff, true);
  }
  return buffer;
};

export const pcm16ToFloat32 = (opts: { buffer: ArrayBuffer }): Float32Array => {
  const view = new DataView(opts.buffer);
  const samples = new Float32Array(opts.buffer.byteLength / 2);
  for (let i = 0; i < samples.length; i++) {
    samples[i] = view.getInt16(i * 2, true) / 32_768;
  }
  return samples;
};

const CAPTURE_WORKLET_CODE = `
class CaptureProcessor extends AudioWorkletProcessor {
  process(inputs) {
    const input = inputs[0];
    if (input && input[0] && input[0].length > 0) {
      this.port.postMessage(input[0]);
    }
    return true;
  }
}
registerProcessor('capture-processor', CaptureProcessor);
`;

export const createAudioPlayer = (opts?: { sampleRate?: number }) => {
  const sampleRate = opts?.sampleRate ?? 24_000;
  let context: AudioContext | null = null;
  let nextStartTime = 0;
  let activeSources: AudioBufferSourceNode[] = [];

  const getContext = () => {
    if (!context) {
      context = new AudioContext({ sampleRate });
    }
    return context;
  };

  return {
    play: (playOpts: { base64: string }) => {
      const ctx = getContext();
      console.log(
        "[AudioPlayer] play, context state:",
        ctx.state,
        "base64 length:",
        playOpts.base64.length
      );
      if (ctx.state === "suspended") {
        console.log("[AudioPlayer] resuming suspended context");
        ctx.resume();
      }

      const pcm16 = base64ToArrayBuffer({ base64: playOpts.base64 });
      const float32 = pcm16ToFloat32({ buffer: pcm16 });
      console.log(
        "[AudioPlayer] decoded samples:",
        float32.length,
        "sampleRate:",
        sampleRate
      );

      const audioBuffer = ctx.createBuffer(1, float32.length, sampleRate);
      audioBuffer.getChannelData(0).set(float32);

      const source = ctx.createBufferSource();
      source.buffer = audioBuffer;
      source.connect(ctx.destination);

      const now = ctx.currentTime;
      const startTime = Math.max(now, nextStartTime);
      source.start(startTime);
      nextStartTime = startTime + audioBuffer.duration;
      console.log(
        "[AudioPlayer] scheduled at:",
        startTime,
        "duration:",
        audioBuffer.duration
      );

      activeSources.push(source);
      source.onended = () => {
        activeSources = activeSources.filter((s) => s !== source);
      };
    },

    stop: () => {
      for (const source of activeSources) {
        try {
          source.stop();
        } catch {
          /* already stopped */
        }
      }
      activeSources = [];
      nextStartTime = 0;
    },
  };
};

export const createMicCapture = (opts?: {
  sampleRate?: number;
  deviceId?: string;
}) => {
  const sampleRate = opts?.sampleRate ?? 24_000;
  let context: AudioContext | null = null;
  let stream: MediaStream | null = null;
  let workletNode: AudioWorkletNode | null = null;
  let callback: ((opts: { base64: string }) => void) | null = null;

  return {
    onData: (cb: (opts: { base64: string }) => void) => {
      callback = cb;
    },

    start: async () => {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          sampleRate,
          ...(opts?.deviceId ? { deviceId: opts.deviceId } : {}),
        },
      });

      context = new AudioContext({ sampleRate });
      const source = context.createMediaStreamSource(stream);

      const blob = new Blob([CAPTURE_WORKLET_CODE], {
        type: "application/javascript",
      });
      const workletUrl = URL.createObjectURL(blob);
      await context.audioWorklet.addModule(workletUrl);
      URL.revokeObjectURL(workletUrl);

      workletNode = new AudioWorkletNode(context, "capture-processor");
      workletNode.port.onmessage = (event: MessageEvent<Float32Array>) => {
        if (!callback) {
          return;
        }
        const pcm16 = float32ToPcm16({ samples: event.data });
        const base64 = arrayBufferToBase64({ buffer: pcm16 });
        callback({ base64 });
      };

      source.connect(workletNode);
      workletNode.connect(context.destination);
    },

    stop: () => {
      workletNode?.disconnect();
      workletNode = null;
      if (stream) {
        for (const track of stream.getTracks()) {
          track.stop();
        }
        stream = null;
      }
      context?.close();
      context = null;
    },
  };
};
