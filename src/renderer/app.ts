// Capri's boot: load her and put her on screen, and wire the chat to the brain.
// Ported and slimmed from capri-macos app.js: the interface, the animations and the UI stay;
// Claude Code watching, guide, reminders, jealousy and pc reactions are gone.

import { Capri } from "./capri.ts";
import { FxLayer, GRAB_FRAMES } from "./fx.ts";
import { Chip, Mask } from "./chip.ts";
import { Panel } from "./panel.ts";
import { Voice } from "./voice.ts";
import { host } from "./host.ts";
import type { HostConfig } from "./host.ts";
import { reducedMotion, pick } from "./util.ts";

// A cut-in is a real frame of her for the anime moments (fx.cutin).
const CUTINS = ["grin", "laugh", "eyes", "many", "look"];

// assets/capri, resolved so they work in dev and in the built app.
const asset = (name: string) =>
  new URL(`./assets/${name}`, import.meta.url).href;

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

// The few labels the panel needs; there is no hard-coded line dictionary here.
const LABELS = {
  state: {
    info: "INFO",
    idle: "IDLE",
    work: "WORK",
    done: "DONE",
    error: "ERR",
    chat: "CHAT",
    alert: "ALERT",
  } as Record<string, string>,
};

// What the model answers with, as she'd say it: no reasoning block, no markdown marks.
function clean(text: string): string {
  return String(text)
    .replace(/<thinking[\s\S]*?(<\/thinking>|$)/g, "")
    .replace(/\[\[[^\]]*(\]\]|$)/g, "")
    .replace(/[*_`#]+/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .trim();
}

// Her face for an answer.
function mood(text: string): string {
  if (/(ha){2,}|lol|mdr|jaja|kkk|хаха/i.test(text)) return "laugh";
  if (text.includes("!")) return "grin";
  if (text.trim().endsWith("?")) return "smug";
  return "look";
}

async function boot() {
  const [config, image, intro, ...cutins] = (await Promise.all([
    host.getConfig(),
    loadImage(asset("capri-full.png")),
    Promise.all(
      GRAB_FRAMES.map((name: string) =>
        loadImage(asset(`intro-${name}.webp`)).catch(() => null),
      ),
    )
      .then((cels) =>
        Promise.all(cels.map((cel) => cel && createImageBitmap(cel))),
      )
      .then((cels) =>
        cels[0]
          ? Object.fromEntries(GRAB_FRAMES.map((name, i) => [name, cels[i]]))
          : null,
      ),
    ...CUTINS.map((name) => loadImage(asset(`cutin-${name}.png`))),
    document.fonts.load('600 16px "Chakra Petch"'),
    document.fonts.load('400 11px "JetBrains Mono"'),
  ])) as unknown as [HostConfig, HTMLImageElement, any, ...HTMLImageElement[]];

  const applyMotion = (setting: string) => {
    reducedMotion.setting = (setting as "auto" | "full" | "reduced") || "auto";
    document.documentElement.dataset.motion = reducedMotion.matches
      ? "reduced"
      : "full";
  };
  applyMotion("auto");
  reducedMotion.onSystemChange(() => applyMotion(reducedMotion.setting));

  const fx = new FxLayer(document.getElementById("fx") as HTMLCanvasElement, {
    cutins: Object.fromEntries(CUTINS.map((name, i) => [name, cutins[i]])),
    intro,
  }) as any;
  fx.resize(innerWidth, innerHeight);
  const chip = new Chip(
    document.getElementById("chip") as HTMLCanvasElement,
  ) as any;
  chip.place(innerWidth, innerHeight);
  const mask = new Mask(
    document.getElementById("mask") as HTMLCanvasElement,
  ) as any;

  const voice = new Voice();
  voice.configure(config);

  const panel = new Panel({
    panel: document.getElementById("panel") as HTMLElement,
    ticker: document.getElementById("ticker") as HTMLElement,
    facesDir: new URL("./assets/capri/", import.meta.url).href,
    labels: LABELS,
  });

  const capri = new Capri({
    root: document.getElementById("capri") as HTMLElement,
    canvas: document.getElementById("sprite") as HTMLCanvasElement,
    image: image as unknown as CanvasImageSource,
    fx,
    voice,
  }) as any;
  capri.wander = true;
  capri.possessWindows = false;
  capri.restOn = "corner";
  capri.setView(innerWidth, innerHeight, innerHeight);
  capri.setScale(config.scale || 0.6);

  // ---- click-through: everywhere except on her body and her panel ----
  let interactive = false;
  let mouse: { x: number; y: number } | null = null;
  const setInteractive = (on: boolean) => {
    if (on === interactive) return;
    interactive = on;
    host.setInteractive(on);
  };
  const refreshHit = () => {
    if (capri.dragging) return setInteractive(true);
    if (!mouse) return setInteractive(false);
    const r = panel.rect();
    const onPanel =
      r &&
      mouse.x >= r.left &&
      mouse.x <= r.right &&
      mouse.y >= r.top &&
      mouse.y <= r.bottom;
    return setInteractive(Boolean(onPanel || capri.hit(mouse.x, mouse.y)));
  };

  window.addEventListener("mousemove", (e) => {
    mouse = { x: e.clientX, y: e.clientY };
    refreshHit();
    chip.pointer =
      chip.visible && chip.contains(mouse.x, mouse.y) ? mouse : null;
    const near = mask.visible && mask.contains(mouse.x, mouse.y, 30);
    mask.pointer = near ? mouse : null;
    if (near && capri.dormant) capri.wake();
  });
  window.addEventListener("mouseup", (e) => e.button === 0 && host.released());
  document.addEventListener("mouseleave", () => {
    mouse = null;
    refreshHit();
  });
  setInterval(async () => {
    const at = await host.cursor().catch(() => null);
    if (at?.inside) {
      mouse = { x: at.x, y: at.y };
      refreshHit();
    }
  }, 2000);
  window.addEventListener("contextmenu", (e) => {
    e.preventDefault();
    if (chip.visible && chip.contains(e.clientX, e.clientY)) host.openMenu();
  });
  window.addEventListener("click", (e) => {
    if (chip.visible && chip.contains(e.clientX, e.clientY) && capri.stowed)
      capri.unstow();
  });

  // ---- wiring ----
  capri.onMove = (head: { x: number; y: number; top: number }) => {
    panel.setAnchor(
      { ...head, lean: capri.pointing ? -capri.pointing.dir : 0 },
      capri.view,
    );
    refreshHit();
  };
  capri.onTeleport = (phase: string) =>
    phase === "start" ? panel.suspend() : panel.resume();
  capri.chipAt = () => chip.center();
  capri.onStow = () => {
    chip.setMode(capri.mode);
    chip.show();
  };
  capri.onUnstow = () => chip.hide();
  capri.onDoze = (phase: string, face: { x: number; y: number }) => {
    if (phase === "start") {
      mask.place(face.x, face.y, capri.scale * 1.1);
      mask.show();
    } else if (phase === "waking") {
      mask.wake();
    } else {
      mask.hide();
    }
  };
  capri.onMode = (mode: string) => chip.setMode(mode);
  panel.onChar = (kind: string) => voice.play("blip", { mood: kind });
  panel.onTalk = (talking: boolean) => talking && capri.perform("talk");
  capri.onMenu = () => host.openMenu();

  // Clicking her: what's going on, or she offers to talk.
  capri.onClick = () => {
    if (panel.visible) panel.hide();
    else openChat();
  };

  // Thrown around: a little reaction, no bond tracking.
  capri.onThrown = ({ how, hard = 0 }: { how: string; hard?: number }) => {
    if (how === "leap") return;
    const face = hard > 0.75 ? "laugh" : "wide";
    panel.say({
      kind: "info",
      face,
      line: how === "ledge" ? "Caught a ledge." : hard > 0.4 ? "Ow." : "Wheee!",
      hold: 3000,
    });
  };
  capri.onDodge = () =>
    panel.say({ kind: "info", face: "smug", line: "Not again.", hold: 2200 });
  capri.onGaze = () => {
    if (!panel.visible && Math.random() < 0.4)
      panel.say({
        kind: "info",
        line: pick(["...", "The sky is quiet.", "Hm."]),
        hold: 3000,
      });
  };

  // ---- talking to her ----
  let sending = false;
  const openChat = () => {
    if (capri.stowed) capri.unstow();
    capri.wake();
    panel.say({
      kind: "chat",
      face: "look",
      line: "",
      tag: "",
      hold: null,
      chat: {
        placeholder: "Talk to Capri…",
        send: "Send",
        close: "Close",
        note: "An AI answers as Capri. It can read and edit files and look at your screen.",
        noteTag: "AI",
        onSend: (text: string) => send(text),
        onPickDir: () => pickDir(),
      },
    });
  };
  const pickDir = async (): Promise<void> => {
    if (sending) return;
    const res = await host.chatPickDir();
    if (res.ok) panel.setDirPicked(true);
  };
  const send = async (text: string) => {
    if (sending) return;
    sending = true;
    panel.chatTurn({ quote: text, face: "look" });
    panel.setChatBusy(true);
    capri.setMode("work");
    voice.play("blip", { mood: "talk" });
    try {
      const res = await host.chatSend({ text });
      const answer = res.ok ? clean(res.data) : res.data;
      if (res.ok) {
        panel.setFace(mood(answer));
        panel.stream(answer, { done: true });
      } else {
        panel.say({ kind: "error", face: "aside", line: answer, hold: 8000 });
      }
    } catch (err) {
      panel.say({
        kind: "error",
        face: "aside",
        line: String((err as Error).message || err),
        hold: 8000,
      });
    } finally {
      sending = false;
      panel.setChatBusy(false);
      capri.setMode("idle");
    }
  };

  // ---- looking at your screen: the AI calls look_at_screen, we play her animation ----
  host.onLook(() => {
    if (capri.busy || capri.dormant || capri.stowed) return;
    const toward = capri.towardCenter();
    capri.perform("curious", toward);
    fx.cutin(...capri.cutinAt(-toward), { kind: "eyes", life: 520 });
    const view = capri.view;
    fx.scan(() => ({ x: 0, y: 0, w: view.w, h: view.floor }), {
      covers: () => [],
    });
    voice.play("charge");
  });

  // ---- config changes ----
  host.onConfig((cfg: HostConfig) => {
    voice.configure(cfg);
    if (cfg.scale && cfg.scale !== capri.scale) capri.setScale(cfg.scale);
  });

  // ---- resize ----
  const applySize = ({ width, height }: { width: number; height: number }) => {
    fx.resize(width, height);
    chip.place(width, height);
    capri.setView(width, height, height);
  };
  window.addEventListener("resize", () =>
    applySize({ width: innerWidth, height: innerHeight }),
  );

  // ---- entrance ----
  await capri.materialize(capri.spot("post"));

  // ---- her idle life: she settles into place and greets you once ----
  setTimeout(() => {
    panel.say({
      kind: "info",
      face: "look",
      line: "Hi. Click me and say something.",
      hold: 4500,
    });
  }, 600);

  // dev handle
  (window as unknown as { dev: unknown }).dev = {
    capri,
    panel,
    fx,
    voice,
    chip,
    mask,
    openChat,
  };
}

boot().catch((err) => console.error("[capri] boot failed", err));
