import { app, BrowserWindow, ipcMain, screen, dialog } from "electron";
import path from "node:path";
import started from "electron-squirrel-startup";
import { CustomAgent } from "./customAgent.ts";
import { load, save } from "./config.ts";
import { onLookAtScreen } from "./screenshot.ts";

// Handle creating/removing shortcuts on Windows when installing/uninstalling.
if (started) {
  app.quit();
}

let overlay: BrowserWindow | null = null;
let agent: CustomAgent | undefined;
let agentReady: Promise<CustomAgent | undefined> | null = null;
// The directory she works in, remembered here (not in the renderer) and appended
// to each message so the agent knows where it's allowed to read and write.
let workingDir: string | undefined;

function ensureAgent() {
  agentReady ??= CustomAgent.create()
    .then((a) => {
      agent = a;
      return a;
    })
    .catch((err) => {
      console.error("[capri] could not start the agent:", err);
      return undefined;
    });
  return agentReady;
}

// The overlay covers the primary screen's work area. Click-through everywhere
// except where the renderer says something is (Capri herself or her panel).
function createWindow() {
  const { workArea } = screen.getPrimaryDisplay();

  overlay = new BrowserWindow({
    x: workArea.x,
    y: workArea.y,
    width: workArea.width,
    height: workArea.height,
    transparent: true,
    frame: false,
    resizable: false,
    movable: false,
    hasShadow: false,
    skipTaskbar: true,
    fullscreenable: false,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
    },
  });

  overlay.setAlwaysOnTop(true, "floating");
  overlay.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  // Start click-through; the renderer turns interaction back on over her body / panel.
  overlay.setIgnoreMouseEvents(true, { forward: true });

  if (MAIN_WINDOW_VITE_DEV_SERVER_URL) {
    overlay.loadURL(MAIN_WINDOW_VITE_DEV_SERVER_URL);
  } else {
    overlay.loadFile(
      path.join(__dirname, `../renderer/${MAIN_WINDOW_VITE_NAME}/index.html`),
    );
  }

  overlay.once("ready-to-show", () => overlay?.show());

  overlay.on("closed", () => {
    overlay = null;
  });
}

function send(channel: string, payload?: unknown) {
  if (overlay && !overlay.isDestroyed())
    overlay.webContents.send(channel, payload);
}

app.whenReady().then(() => {
  createWindow();
  ensureAgent();

  // The AI decided to look at the screen: play her scan animation in the renderer.
  onLookAtScreen(() => send("capri:look"));

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

// ---------- IPC: the interface's window.host ----------

ipcMain.handle("config:get", () => load());
ipcMain.handle("config:set", (_e, patch) => {
  const next = save(patch ?? {});
  send("capri:config", next);
  return next;
});

// Click-through: on over her body / her panel, off everywhere else.
ipcMain.on("overlay:interactive", (_e, on) => {
  overlay?.setIgnoreMouseEvents(!on, { forward: true });
});

// Click-through can swallow forwarded moves after sleep: put them back.
ipcMain.on("overlay:rearm", () => {
  overlay?.setIgnoreMouseEvents(false);
  overlay?.setIgnoreMouseEvents(true, { forward: true });
});

ipcMain.on("overlay:released", () => {
  // a click on her finished: nothing to give back, the overlay is not an app window
});

ipcMain.handle("overlay:cursor", () => {
  const p = screen.getCursorScreenPoint();
  const b = overlay?.getBounds() ?? { x: 0, y: 0, width: 0, height: 0 };
  const x = p.x - b.x;
  const y = p.y - b.y;
  return {
    x,
    y,
    inside: x >= 0 && y >= 0 && x < b.width && y < b.height,
    display: screen.getPrimaryDisplay().id,
  };
});

// One screen: the whole app lives on it.
ipcMain.handle("screens:list", () => {
  const d = screen.getPrimaryDisplay();
  const b = overlay?.getBounds() ?? d.workArea;
  return {
    current: d.id,
    origin: { x: b.x, y: b.y },
    list: [{ id: d.id, x: b.x, y: b.y, w: b.width, h: b.height }],
  };
});

ipcMain.handle("sounds:list", () => []);

// A chat message to Capri: run the agent, hand back the whole answer.
ipcMain.handle("chat:send", async (_e, request: { text?: string }) => {
  const text = String(request?.text ?? "").trim();
  if (!text) return { ok: false, data: "Nothing to say." };

  const a = agent ?? (await ensureAgent());
  if (!a) return { ok: false, data: "No model configured." };
  // The working directory lives in the backend, so the renderer's message stays clean.
  const prompt = workingDir
    ? `[Working directory: ${workingDir}]\n\n${text}`
    : text;
  return await a.sendMessage(prompt);
});

ipcMain.handle("chat:pickDir", async (event) => {
  const { canceled, filePaths } = await dialog.showOpenDialog(
    BrowserWindow.fromWebContents(event.sender)!,
    {
      properties: ["openDirectory"],
    },
  );
  const dir = canceled ? undefined : filePaths[0];
  if (!dir) return { ok: false, data: "" };

  // Give the agent filesystem access to the chosen directory right away.
  const a = agent ?? (await ensureAgent());
  if (a) await a.setWorkingDir(dir);
  workingDir = dir;
  return { ok: true, data: dir };
});

// Her panel's copy-to-clipboard is out of scope; keep a stub so the  interface's call is safe.
ipcMain.handle("panel:copy", async () => ({ ok: false }));

ipcMain.handle("panel:snap", async () => ({ ok: false, data: "" }));
