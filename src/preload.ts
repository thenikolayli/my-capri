import { contextBridge, ipcRenderer } from "electron";

const on = (channel: string) => (fn: (payload: unknown) => void) => {
  const listener = (_e: unknown, payload: unknown) => fn(payload);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
};

contextBridge.exposeInMainWorld("host", {
  // settings
  getConfig: () => ipcRenderer.invoke("config:get"),
  setConfig: (patch: unknown) => ipcRenderer.invoke("config:set", patch),
  onConfig: on("capri:config"),
  // click-through
  setInteractive: (on: boolean) =>
    ipcRenderer.send("overlay:interactive", Boolean(on)),
  rearm: () => ipcRenderer.send("overlay:rearm"),
  released: () => ipcRenderer.send("overlay:released"),
  cursor: () => ipcRenderer.invoke("overlay:cursor"),
  // screens (one, but the interface expects the shape)
  screens: () => ipcRenderer.invoke("screens:list"),
  // sounds (synthesized in the renderer; no custom files to list)
  listSounds: () => ipcRenderer.invoke("sounds:list"),
  // talking to Capri
  chatSend: (request: { text: string }) =>
    ipcRenderer.invoke("chat:send", request),
  chatPickDir: () => ipcRenderer.invoke("chat:pickDir"),
  // when the AI looks at the screen
  onLook: on("capri:look"),
  // her panel's picture
  copyImage: (rect: unknown) => ipcRenderer.invoke("panel:copy", rect),
  snapshot: (rect: unknown) => ipcRenderer.invoke("panel:snap", rect),
  // no menu: a no-op so the ported code still works
  openMenu: () => {},
});
