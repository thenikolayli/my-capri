import { MCPServerStdio } from "@openai/agents";

// opens a directory by creating a new filesystem mcp server and adds it to the agent
export async function startBraveMCP(
  braveAPIKey: string,
): Promise<{ ok: true; data: MCPServerStdio } | { ok: false; data: string }> {
  const newServer = new MCPServerStdio({
    name: `Brave Search MCP Server`,
    command: process.execPath,
    args: [
      require.resolve("@brave/brave-search-mcp-server/dist/index.js"),
      "--transport",
      "stdio",
    ],
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: "1",
      BRAVE_API_KEY: braveAPIKey,
    },
  });

  try {
    await newServer.connect();
  } catch (err) {
    return { ok: false, data: `Error connecting new MCP server: ${err}` };
  }
  return { ok: true, data: newServer };
}
