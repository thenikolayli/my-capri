import { app } from "electron";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import path from "node:path";

// The whole configuration: where the model lives, what key to use, and which model.
// One small JSON file in the app's user-data folder, nothing else.
export interface CapriConfig {
  baseURL: string;
  apiKey: string;
  model: string;
  scale: number;
  muted: boolean;
  volume: number;
  braveAPIKey: string;
}

const DEFAULTS: CapriConfig = {
  baseURL: "https://api.openai.com/v1",
  apiKey: "",
  model: "gpt-4o-mini",
  scale: 0.6,
  muted: false,
  volume: 0.7,
  braveAPIKey: "",
};

let cache: CapriConfig | null = null;

function file(): string {
  return path.join(app.getPath("userData"), "config.json");
}

export function load(fresh = false): CapriConfig {
  if (cache && !fresh) return cache;
  try {
    cache = {
      ...DEFAULTS,
      ...JSON.parse(readFileSync(file(), "utf8")),
    };
  } catch {
    cache = { ...DEFAULTS };
    writeFileSync(file(), JSON.stringify(DEFAULTS, null, 2));
  }
  return cache as CapriConfig;
}

export function save(patch: Partial<CapriConfig>): CapriConfig {
  cache = { ...load(), ...patch };
  try {
    mkdirSync(path.dirname(file()), { recursive: true });
    writeFileSync(file(), JSON.stringify(cache, null, 2));
  } catch (err) {
    console.error("[capri] could not save config:", (err as Error).message);
  }
  return cache;
}
