import {
  Agent,
  run,
  setDefaultOpenAIClient,
  setOpenAIAPI,
  setTracingDisabled,
  type AgentInputItem,
} from '@openai/agents';
import OpenAI from 'openai';
import { closeDirTool, openDirTool, switchDirTool } from './filesystem.ts';
import { memorize, remember } from './memory.ts';
import { lookAtScreenTool } from './screenshot.ts';
import { load } from './config.ts';
import sysprompt from './sysprompt.md?raw';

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

  public static async create(): Promise<CustomAgent | undefined> {
    const { baseURL, apiKey, model } = load();
    if (!apiKey) {
      console.error('[capri] no API key set in config.json');
      return undefined;
    }

    const customClient = new OpenAI({ baseURL, apiKey });
    setDefaultOpenAIClient(customClient);
    setOpenAIAPI('responses');
    setTracingDisabled(true);

    const agent = new Agent<CustomAgentContext>({
      name: 'Capri',
      model,
      tools: [
        openDirTool,
        closeDirTool,
        switchDirTool,
        memorize,
        lookAtScreenTool,
      ],
    });
    const ctx: CustomAgentContext = { agent };

    return new CustomAgent(agent, ctx, sysprompt);
  }

  public async sendMessage(
    prompt: string,
  ): Promise<{ ok: boolean; data: string }> {
    this.agent.instructions = `${this.sysprompt}\n\n## Memories\n${await remember()}`;

    // yours, then the run, then hers: the history stays in order.
    this.messages.push({ role: 'user', content: [{ type: 'input_text', text: prompt }] });
    this.trimHistory();

    const result = (
      await run(this.agent, this.messages, { context: this.runContext })
    ).finalOutput;
    if (result == undefined) {
      // failed: pop your prompt back off so it isn't remembered as answered
      this.messages.pop();
      return { ok: false, data: 'Failed to prompt' };
    }

    this.messages.push({
      role: 'assistant',
      status: 'completed',
      content: [{ type: 'output_text', text: result }],
    });
    this.trimHistory();
    return { ok: true, data: result };
  }

  private trimHistory() {
    if (this.messages.length > MAX_MESSAGES) this.messages.splice(0, this.messages.length - MAX_MESSAGES);
  }
}
