import { tool } from "@openai/agents";
import { z } from "zod";
import { appendFile, readFile } from "node:fs/promises";
import { app } from "electron";
import path from "node:path";

// Memories live in the app's user-data folder, one line each.
function memoriesPath(): string {
  return path.join(app.getPath("userData"), "memories.md");
}

export const memorize = tool({
  name: "memorize",
  description: "Memorizes something to remember in future chats",
  parameters: z.object({ memory: z.string() }),
  execute: async ({ memory }) => {
    await appendFile(memoriesPath(), ` - ${memory}\n`);
    return "Memory saved.";
  },
});

export async function remember() {
  return await readFile(memoriesPath(), "utf-8").catch(() => "");
}