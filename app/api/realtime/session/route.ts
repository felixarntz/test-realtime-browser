const OPENAI_SESSIONS_URL = "https://api.openai.com/v1/realtime/sessions";

export const POST = async (request: Request) => {
  const body = (await request.json()) as {
    model?: string;
    voice?: string;
  };

  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return Response.json(
      { error: "OPENAI_API_KEY is not configured" },
      { status: 500 }
    );
  }

  const model = body.model ?? "gpt-realtime";
  const voice = body.voice ?? "verse";

  const response = await fetch(OPENAI_SESSIONS_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      "OpenAI-Beta": "realtime=v1",
    },
    body: JSON.stringify({ model, voice }),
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
    model,
  });
};
