import { MCPServerStdio, RunContext, tool } from "@openai/agents";
import { z } from "zod";
import type { CustomAgentContext } from "./customAgent.ts";

export const openDirTool = tool({
  name: "open_dir",
  description: "Open a specific directory with read and write permissions.",
  parameters: z.object({ absolutePath: z.string() }),
  execute: async (
    { absolutePath },
    runContext?: RunContext<CustomAgentContext>,
  ) => {
    if (runContext == undefined) {
      return "No run context.";
    }

    await openDir(absolutePath, runContext);

    return `New MCP Filesystem Server for ${absolutePath} added and is now accessible.`;
  },
});

export const closeDirTool = tool({
  name: "close_dir",
  description: "Close an open directory.",
  parameters: z.object({ absolutePath: z.string() }),
  execute: async (
    { absolutePath },
    runContext?: RunContext<CustomAgentContext>,
  ) => {
    if (runContext == undefined) {
      return "No run context.";
    }

    await closeDir(absolutePath, runContext);

    return `Closed directory at${absolutePath}.`;
  },
});

export const switchDirTool = tool({
  name: "switch_dir",
  description: "Switches from one directory to another.",
  parameters: z.object({
    absolutePathOld: z.string(),
    absolutePathNew: z.string(),
  }),
  execute: async (
    { absolutePathOld, absolutePathNew },
    runContext?: RunContext<CustomAgentContext>,
  ) => {
    if (runContext == undefined) {
      return "No run context.";
    }

    await closeDir(absolutePathOld, runContext);
    await openDir(absolutePathNew, runContext);

    return `Switched from directory at ${absolutePathOld} to ${absolutePathNew}`;
  },
});

// opens a directory by creating a new filesystem mcp server and adds it to the agent
async function openDir(
  absolutePath: string,
  runContext: RunContext<CustomAgentContext>,
) {
  console.log(process.execPath);

  const newServer = new MCPServerStdio({
    name: `Filesystem MCP Server for ${absolutePath}`,
    command: process.execPath,
    args: [
      require.resolve("@modelcontextprotocol/server-filesystem/dist/index.js"),
      absolutePath,
    ],
    env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" },
  });

  try {
    await newServer.connect();
  } catch (err) {
    return `Error connecting new MCP server: ${err}`;
  }
  runContext.context.agent.mcpServers.push(newServer);
}

// closes a directory by closing and removing its filesystem mcp server
async function closeDir(
  absolutePath: string,
  runContext: RunContext<CustomAgentContext>,
) {
  const targetServer = runContext.context.agent.mcpServers.find((each) =>
    each.name.includes(absolutePath),
  );
  if (targetServer == undefined) {
    // return `Failed to close directory at ${absolutePath}; no servers found.`;
    return;
  }

  runContext.context.agent.mcpServers =
    runContext.context.agent.mcpServers.filter(
      (each) => each.name !== targetServer.name,
    );
  await targetServer.close();
}
