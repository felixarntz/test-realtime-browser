interface ToolDefinition {
  description: string;
  name: string;
  parameters: {
    type: "object";
    properties: Record<string, { type: string; description: string }>;
    required: string[];
  };
}

const getWeatherTool: ToolDefinition = {
  name: "get_weather",
  description: "Get the current weather for a given location.",
  parameters: {
    type: "object",
    properties: {
      location: {
        type: "string",
        description: "City name, e.g. San Francisco",
      },
    },
    required: ["location"],
  },
};

export const TOOLS: ToolDefinition[] = [getWeatherTool];

export const executeToolCall = (opts: {
  name: string;
  args: Record<string, unknown>;
}): string => {
  if (opts.name === "get_weather") {
    return JSON.stringify({
      location: opts.args.location,
      temperature: "72°F",
      condition: "Sunny",
      humidity: "45%",
    });
  }
  return JSON.stringify({ error: `Unknown tool: ${opts.name}` });
};
