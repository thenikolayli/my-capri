// The interface's window.host, as exposed by preload.ts.

export interface HostConfig {
  baseURL: string;
  apiKey: string;
  model: string;
  scale: number;
  muted: boolean;
  volume: number;
}

export interface Host {
  getConfig(): Promise<HostConfig>;
  setConfig(patch: Partial<HostConfig>): Promise<HostConfig>;
  onConfig(fn: (cfg: HostConfig) => void): () => void;
  setInteractive(on: boolean): void;
  rearm(): void;
  released(): void;
  cursor(): Promise<{
    x: number;
    y: number;
    inside: boolean;
    display: number;
  } | null>;
  screens(): Promise<{
    current: number;
    origin: { x: number; y: number };
    list: Array<{ id: number; x: number; y: number; w: number; h: number }>;
  }>;
  listSounds(): Promise<Array<{ name: string; url: string }>>;
  chatSend(request: { text: string }): Promise<{ ok: boolean; data: string }>;
  chatPickDir(): Promise<{ ok: boolean; data: string }>;
  onLook(fn: () => void): () => void;
  copyImage(rect: unknown): Promise<{ ok: boolean }>;
  openMenu(): void;
}

export const host = (window as unknown as { host: Host }).host;
