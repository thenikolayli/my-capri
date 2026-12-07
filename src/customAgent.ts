import {
  Agent,
  run,
  RunContext,
  setDefaultOpenAIClient,
  setOpenAIAPI,
  setTracingDisabled,
  type AgentInputItem,
} from "@openai/agents";
import OpenAI from "openai";
import {
  closeDir,
  closeDirTool,
  openDir,
  openDirTool,
  switchDirTool,
} from "./filesystem.ts";
import { memorize, remember } from "./memory.ts";
import { lookAtScreenTool } from "./screenshot.ts";
import { load } from "./config.ts";
import sysprompt from "./sysprompt.md?raw";
import { startBraveMCP } from "./braveSearch.ts";

export class CustomAgentContext {
  agent: Agent<CustomAgentContext>;

  constructor(agent: Agent<CustomAgentContext>) {
    this.agent = agent;
  }
}

// How many messages (turns × 2) she keeps in mind at once, so the context window doesn't
// grow without bound. Oldest ones drop off the front.
const MAX_MESSAGES = 20;

export class CustomAgent {
  agent: Agent<CustomAgentContext>;
  runContext: CustomAgentContext;
  sysprompt: string;
  messages: AgentInputItem[] = [];
  workingDir: string | undefined;

  private constructor(
    agent: Agent<CustomAgentContext>,
    runContext: CustomAgentContext,
    sysprompt: string,
  ) {
    this.agent = agent;
    this.runContext = runContext;
    this.sysprompt = sysprompt;
  }

  // Forget the conversation so far (her chat's "forget" would call this).
  clearHistory() {
    this.messages = [];
  }

  // The directory Capri is allowed to read and write in. Switching it closes the
  // previous one and opens the new as a filesystem MCP server so her tools can use it.
  async setWorkingDir(absolutePath: string): Promise<void> {
    const ctx = new RunContext<CustomAgentContext>(this.runContext);
    if (this.workingDir && this.workingDir !== absolutePath) {
      await closeDir(this.workingDir, ctx);
    }
    await openDir(absolutePath, ctx);
    this.workingDir = absolutePath;
  }

  public static async create(): Promise<CustomAgent | undefined> {
    const config = load();
    if (!config.apiKey) {
      console.error("[capri] no API key set in config.json");
      return undefined;
    }

    const customClient = new OpenAI({
      baseURL: config.baseURL,
      apiKey: config.apiKey,
    });
    setDefaultOpenAIClient(customClient);
    setOpenAIAPI("responses");
    setTracingDisabled(true);

    const agent = new Agent<CustomAgentContext>({
      name: "Capri",
      model: config.model,
      tools: [
        openDirTool,
        closeDirTool,
        switchDirTool,
        memorize,
        lookAtScreenTool,
      ],
    });
    const ctx: CustomAgentContext = { agent };

    const braveMCPServer = await startBraveMCP(config.braveAPIKey);
    if (braveMCPServer.ok) {
      agent.mcpServers = [braveMCPServer.data];
    }

    return new CustomAgent(agent, ctx, sysprompt);
  }

  public async sendMessage(
    prompt: string,
  ): Promise<{ ok: boolean; data: string }> {
    this.agent.instructions = `${this.sysprompt}\n\n## Memories\n${await remember()}`;

    // yours, then the run, then hers: the history stays in order.
    this.messages.push({
      role: "user",
      content: [{ type: "input_text", text: prompt }],
    });
    this.trimHistory();

    const result = (
      await run(this.agent, this.messages, { context: this.runContext })
    ).finalOutput;
    if (result == undefined) {
      // failed: pop your prompt back off so it isn't remembered as answered
      this.messages.pop();
      return { ok: false, data: "Failed to prompt" };
    }

    this.messages.push({
      role: "assistant",
      status: "completed",
      content: [{ type: "output_text", text: result }],
    });
    this.trimHistory();
    return { ok: true, data: result };
  }

  private trimHistory() {
    if (this.messages.length > MAX_MESSAGES)
      this.messages.splice(0, this.messages.length - MAX_MESSAGES);
  }
}
