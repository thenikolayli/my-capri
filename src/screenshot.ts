import { tool } from "@openai/agents";
import { Monitor } from "node-screenshots";
import { z } from "zod";

// When the AI decides to look at the screen, the interface plays Capri's
// look-at-your-screen animation. main.ts subscribes to this to tell the renderer.
type LookListener = () => void;
const lookListeners = new Set<LookListener>();

export function onLookAtScreen(fn: LookListener): () => void {
  lookListeners.add(fn);
  return () => lookListeners.delete(fn);
}

function announceLook() {
  for (const fn of lookListeners) {
    try {
      fn();
    } catch (err) {
      console.error("[capri] look listener failed:", (err as Error).message);
    }
  }
}

export const lookAtScreenTool = tool({
  name: "look_at_screen",
  description:
    "Takes a screenshot of the current screen and looks at it. " +
    "Call this proactively whenever the user's message is vague, ambiguous, or references " +
    "something without saying what it is (e.g. 'what's this about', 'this one', 'how should I do that'), " +
    "or whenever you need current on-screen context to answer accurately. " +
    "Do not ask the user to clarify before looking — look first.",
  parameters: z.object({}),
  execute: async () => {
    // the animation plays while the screenshot is taken
    announceLook();
    const image = await Monitor.all()[0].captureImage();
    const b64 = (await image.toJpeg()).toString("base64");
    return {
      type: "image",
      image: `data:image/jpeg;base64,${b64}`,
      detail: "auto",
    };
  },
});
