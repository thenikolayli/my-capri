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
    "Takes a screenshot of the current screen and looks at it." +
    "If the prompt asks a question but doesn't have enough context for you to answer, " +
    "use this tool to look at the screen.",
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
