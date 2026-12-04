import { app } from "electron";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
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
}

const DEFAULTS: CapriConfig = {
  baseURL: "https://api.openai.com/v1",
  apiKey: "",
  model: "gpt-4o-mini",
  scale: 0.6,
  muted: false,
  volume: 0.7,
};

let cache: CapriConfig | null = null;

function file(): string {
  return path.join(app.getPath("userData"), "config.json");
}

function envDefaults(): Partial<CapriConfig> {
  // A .env from the working directory, or the brain's src/.env, as a dev convenience.
  // The JSON config file is the real source of truth and always wins.
  for (const p of [".env", "src/.env"]) {
    try {
      process.loadEnvFile?.(p);
      break;
    } catch {
      // not there, try the next
    }
  }
  const from = (key: string): string | undefined =>
    process.env[key]?.trim() || undefined;
  return {
    baseURL: from("BASE_URL"),
    apiKey: from("API_KEY"),
    model: from("MODEL"),
  };
}

export function load(fresh = false): CapriConfig {
  if (cache && !fresh) return cache;
  try {
    cache = {
      ...DEFAULTS,
      ...envDefaults(),
      ...JSON.parse(readFileSync(file(), "utf8")),
    };
  } catch {
    cache = { ...DEFAULTS, ...envDefaults() };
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
