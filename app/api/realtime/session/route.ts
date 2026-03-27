import { TOOLS } from "@/lib/realtime/tools";

const OPENAI_SESSIONS_URL = "https://api.openai.com/v1/realtime/sessions";
const GOOGLE_AUTH_TOKENS_URL =
  "https://generativelanguage.googleapis.com/v1alpha/auth_tokens";

type ProviderId = "openai" | "google" | "xai";

const createOpenAISession = async (opts: { model: string; voice: string }) => {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return Response.json(
      { error: "OPENAI_API_KEY is not configured" },
      { status: 500 }
    );
  }

  const response = await fetch(OPENAI_SESSIONS_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      "OpenAI-Beta": "realtime=v1",
    },
    body: JSON.stringify({ model: opts.model, voice: opts.voice }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    return Response.json(
      { error: `OpenAI error (${response.status}): ${errorText}` },
      { status: 502 }
    );
  }

  const data = await response.json();
  return Response.json({
    token: data.client_secret?.value,
    expiresAt: data.client_secret?.expires_at,
    model: opts.model,
  });
};

const createGoogleSession = async (opts: { model: string }) => {
  const apiKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY;
  if (!apiKey) {
    return Response.json(
      { error: "GOOGLE_GENERATIVE_AI_API_KEY is not configured" },
      { status: 500 }
    );
  }

  const expireTime = new Date(Date.now() + 5 * 60 * 1000).toISOString();

  const response = await fetch(
    `${GOOGLE_AUTH_TOKENS_URL}?key=${encodeURIComponent(apiKey)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        uses: 0,
        expireTime,
        bidiGenerateContentSetup: {
          model: opts.model,
          generationConfig: {
            responseModalities: ["AUDIO"],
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
        },
      }),
    }
  );

  if (!response.ok) {
    const errorText = await response.text();
    return Response.json(
      { error: `Google error (${response.status}): ${errorText}` },
      { status: 502 }
    );
  }

  const data = await response.json();
  return Response.json({
    token: data.name,
    model: opts.model,
  });
};

export const POST = async (request: Request) => {
  const body = (await request.json()) as {
    providerId?: ProviderId;
    model?: string;
    voice?: string;
  };

  const providerId = body.providerId ?? "openai";

  switch (providerId) {
    case "google":
      return createGoogleSession({
        model: body.model ?? "models/gemini-3.1-flash-live-preview",
      });
    case "openai":
      return createOpenAISession({
        model: body.model ?? "gpt-realtime",
        voice: body.voice ?? "verse",
      });
    case "xai":
      return Response.json(
        { error: "xAI provider not yet supported" },
        { status: 501 }
      );
    default:
      return Response.json(
        { error: `Unknown provider: ${providerId}` },
        { status: 400 }
      );
  }
};
