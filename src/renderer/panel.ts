// The transmission panel next to Capri: her line, and the chat you talk to her through.
// Trimmed to the chat + a few message kinds (ported from capri-macos).

import { clamp, reducedMotion } from "./util.ts";

const NOISE = "▚▞▙▟░▒#%&/\\<>01XZ";
const DECODE_STEP_MS = 28;

// Her faces (frames from the show), the file names under the assets folder.
export const FACES: Record<string, string> = {
  calm: "face-calm.png",
  aside: "face-aside.png",
  smug: "face-smug.png",
  wide: "face-wide.png",
  look: "face-look.png",
  laugh: "face-laugh.png",
  many: "face-many.png",
  grin: "capri-face.png",
};
const KIND_FACE: Record<string, string> = {
  alert: "many",
  done: "look",
  error: "laugh",
  work: "calm",
  idle: "calm",
  chat: "look",
  info: "calm",
};
const PRIORITY: Record<string, number> = {
  info: 1,
  idle: 1,
  work: 2,
  done: 3,
  error: 3,
  chat: 3,
  alert: 4,
};

type Message = {
  kind: string;
  line?: string;
  tag?: string;
  quote?: string;
  badge?: string;
  face?: string;
  hold?: number | null;
  summary?: string;
  actions?: Array<{ id: string; label: string; primary?: boolean }>;
  chat?: {
    placeholder: string;
    send: string;
    close: string;
    note?: string;
    noteTag?: string;
    secret?: boolean;
    onSend?: (text: string) => void;
    onPickDir?: () => void;
  };
  onAction?: (id: string) => void;
  onLeave?: () => void;
};

export class Panel {
  el: HTMLElement;
  tickerEl: HTMLElement;
  facesDir: string;
  line: HTMLElement;
  portrait: HTMLImageElement;
  quote: HTMLElement;
  reply: HTMLElement;
  actions: HTMLElement;
  summary: HTMLElement;
  tag: HTMLElement;
  state: HTMLElement;
  tickerVerb: HTMLElement;
  tickerTarget: HTMLElement;
  chatForm: HTMLFormElement;
  chatInput: HTMLInputElement;
  chatSend: HTMLButtonElement;
  chatPickDir: HTMLButtonElement;
  chatClose: HTMLButtonElement;
  note: HTMLElement;
  labels: { state: Record<string, string> };
  current: any = null;
  hideTimer: any = null;
  decodeTimer: any = null;
  streamTimer: any = null;
  anchor: { x: number; y: number; side: number } = { x: 0, y: 0, side: 1 };
  view = { w: innerWidth, h: innerHeight };
  onChar: ((kind: string) => void) | null = null;
  onTalk: ((talking: boolean) => void) | null = null;
  suspended = false;
  leaving = false;
  streamTo: string[] = [];
  streamAt: string[] = [];
  streamShown = 0;
  streamDone = false;

  constructor({
    panel,
    ticker,
    facesDir,
    labels,
  }: {
    panel: HTMLElement;
    ticker: HTMLElement;
    facesDir: string;
    labels: { state: Record<string, string> };
  }) {
    this.el = panel;
    this.tickerEl = ticker;
    this.facesDir = facesDir;
    this.labels = labels;
    this.line = panel.querySelector(".panel__line")!;
    this.portrait = panel.querySelector(".panel__face img")!;
    this.quote = panel.querySelector(".panel__quote")!;
    this.reply = panel.querySelector(".panel__reply")!;
    this.actions = panel.querySelector(".panel__actions")!;
    this.summary = panel.querySelector(".panel__summary")!;
    this.tag = panel.querySelector(".panel__tag")!;
    this.state = panel.querySelector(".panel__state")!;
    this.tickerVerb = ticker.querySelector(".ticker__verb")!;
    this.tickerTarget = ticker.querySelector(".ticker__target")!;

    this.chatForm = panel.querySelector(".panel__chat")!;
    this.chatInput = panel.querySelector(".panel__input")!;
    this.chatSend = panel.querySelector(".panel__send")!;
    this.chatPickDir = panel.querySelector(".panel__pick__dir")!;
    this.chatClose = panel.querySelector(".panel__close")!;
    this.note = panel.querySelector(".panel__note")!;
    this.chatForm.addEventListener("click", (e) => e.stopPropagation());
    this.chatForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const text = this.chatInput.value.trim();
      if (!text || this.chatInput.disabled) return;
      this.chatInput.value = "";
      this.current?.chat?.onSend?.(text);
    });
    this.chatInput.addEventListener("keydown", (e) => {
      if (e.key === "Escape") this.hide();
    });
    this.chatClose.addEventListener("click", () => this.hide());
    this.chatPickDir.addEventListener("click", () => {
      this.current?.chat?.onPickDir?.();
    });
    this.el.addEventListener("click", () => {
      if (this.current?.chat) this.chatInput.focus();
      else this.hide();
    });
    this.portrait.addEventListener("animationend", (e) => {
      if ((e as AnimationEvent).animationName === "face-swap")
        this.portrait.classList.remove("is-swapping");
    });
  }

  get visible() {
    return !this.el.hidden && !this.suspended && !this.leaving;
  }

  say(msg: Message): boolean {
    const cur = this.current;
    if (
      cur &&
      this.visible &&
      cur.kind !== msg.kind &&
      PRIORITY[cur.kind] > PRIORITY[msg.kind] &&
      performance.now() - cur.at < 2600
    ) {
      return false;
    }
    if (cur?.chat && !this.el.hidden && !this.leaving && PRIORITY[msg.kind] < 4)
      return false;
    cur?.onLeave?.();
    this.current = { ...msg, at: performance.now() };
    clearTimeout(this.hideTimer);

    this.el.dataset.kind = msg.kind;
    this.setFace(msg.face || KIND_FACE[msg.kind] || "grin");
    this.tag.textContent = msg.tag || "";
    this.state.textContent = msg.badge || this.labels.state[msg.kind] || "";
    this.quote.textContent = msg.quote || "";
    this.quote.hidden = !msg.quote;
    this.reply.textContent = "";
    this.reply.hidden = true;
    this.renderActions(msg.actions ?? [], msg.onAction);
    this.renderChat(msg.chat);
    this.summary.textContent = msg.summary || "";
    this.summary.hidden = !msg.summary;

    this.tickerEl.hidden = true;
    this.leaving = false;
    this.el.hidden = false;
    this.el.classList.remove("is-leaving");
    this.replayEnter();
    this.place();
    this.decode(msg.line || "", msg.kind);

    if (msg.hold) this.hideTimer = setTimeout(() => this.hide(), msg.hold);
    return true;
  }

  renderActions(
    actions: Array<{ id: string; label: string; primary?: boolean }> = [],
    onAction: ((id: string) => void) | null = null,
  ) {
    this.actions.replaceChildren(
      ...actions.map(({ id, label, primary }) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = primary
          ? "panel__action is-primary"
          : "panel__action";
        button.dataset.id = id;
        button.textContent = label;
        button.addEventListener("click", (e) => {
          e.stopPropagation();
          if (onAction) onAction(id);
        });
        return button;
      }),
    );
    this.actions.hidden = !actions.length;
  }

  setActions(
    actions: Array<{ id: string; label: string; primary?: boolean }>,
    onAction: (id: string) => void,
  ) {
    if (!this.current) return;
    this.current.actions = actions;
    this.renderActions(actions, onAction);
    this.place();
  }

  renderChat(chat: Message["chat"]) {
    this.el.classList.toggle("is-chat", Boolean(chat));
    this.line.classList.remove("is-streaming");
    this.chatForm.hidden = !chat;
    this.note.hidden = !chat?.note;
    if (!chat) return;
    this.chatInput.type = chat.secret ? "password" : "text";
    this.chatInput.placeholder = chat.placeholder;
    this.chatInput.setAttribute("aria-label", chat.placeholder);
    this.chatInput.disabled = false;
    this.chatSend.disabled = false;
    this.chatSend.textContent = chat.send;
    this.chatClose.setAttribute("aria-label", chat.close);
    if (chat.note) {
      const tag = document.createElement("b");
      tag.textContent = chat.noteTag || "";
      this.note.replaceChildren(...(chat.noteTag ? [tag, " "] : []), chat.note);
    }
    requestAnimationFrame(() => this.chatInput.focus());
  }

  // A chat turn: what you said goes up top, her answer starts coming in under it.
  chatTurn({ quote, face }: { quote: string; face?: string }) {
    if (!this.current?.chat) return;
    clearInterval(this.decodeTimer);
    this.stopStream();
    this.setFace(face);
    this.quote.textContent = quote;
    this.quote.hidden = !quote;
    this.line.textContent = "";
    this.line.classList.add("is-streaming");
    this.place();
  }

  // Her answer so far (done: all of it), decoding in through noise.
  stream(text: string, { done = false }: { done?: boolean } = {}) {
    if (!this.current?.chat) return;
    this.streamTo = [...text];
    this.streamDone = done;
    let same = 0;
    const max = Math.min(this.streamShown, this.streamTo.length);
    while (same < max && this.streamTo[same] === this.streamAt[same]) same++;
    this.streamShown = same;
    if (reducedMotion.matches) {
      this.streamShown = this.streamTo.length;
      return this.streamStep();
    }
    this.streamTimer ??= setInterval(() => this.streamStep(), DECODE_STEP_MS);
  }

  streamStep() {
    const chars = this.streamTo;
    const behind = chars.length - this.streamShown;
    this.streamShown += Math.min(behind, Math.max(2, Math.ceil(behind / 14)));
    this.streamAt = chars.slice(0, this.streamShown);
    const caughtUp = this.streamShown >= chars.length;
    if (caughtUp && this.streamDone) {
      this.stopStream();
      this.line.textContent = chars.join("");
      this.line.classList.remove("is-streaming");
      this.glitchLine();
    } else {
      let tail = "";
      for (let i = 0; i < (caughtUp ? 2 : Math.min(6, behind)); i++) {
        tail +=
          chars[this.streamShown + i] === " "
            ? " "
            : NOISE[Math.floor(Math.random() * NOISE.length)];
      }
      this.line.textContent = this.streamAt.join("") + tail;
      this.line.classList.add("is-streaming");
    }
    this.line.scrollTop = this.line.scrollHeight;
    this.place();
  }

  stopStream() {
    clearInterval(this.streamTimer);
    this.streamTimer = null;
    this.streamShown = 0;
    this.streamAt = [];
  }

  glitchLine() {
    if (reducedMotion.matches) return;
    this.line.classList.remove("is-glitching");
    void this.line.offsetWidth;
    this.line.classList.add("is-glitching");
  }

  setChatBusy(busy: boolean) {
    this.chatInput.disabled = busy;
    this.chatSend.disabled = busy;
    if (!busy && this.current?.chat) this.chatInput.focus();
  }

  // Reflect whether a working directory is picked: the pick button flips + to *.
  setDirPicked(picked: boolean) {
    this.chatPickDir.textContent = picked ? "*" : "+";
    this.chatPickDir.setAttribute(
      "aria-label",
      picked ? "Working directory set" : "Pick a working directory",
    );
  }

  setFace(name?: string) {
    const file = FACES[name || "grin"] || FACES.grin;
    const src = new URL(`./assets/${file}`, import.meta.url).href;
    if (this.portrait.getAttribute("src") === src) return;
    this.portrait.setAttribute("src", src);
    if (reducedMotion.matches) return;
    this.portrait.classList.remove("is-swapping");
    void this.portrait.offsetWidth;
    this.portrait.classList.add("is-swapping");
  }

  hide() {
    clearTimeout(this.hideTimer);
    clearInterval(this.decodeTimer);
    this.stopStream();
    this.onTalk?.(false);
    if (this.el.hidden || this.leaving) return;
    const gone = this.current;
    this.current = null;
    this.leaving = true;
    if (gone) gone.onLeave?.();
    if (reducedMotion.matches) {
      this.el.hidden = true;
    } else {
      this.el.classList.add("is-leaving");
      setTimeout(() => {
        if (this.leaving) this.el.hidden = true;
      }, 150);
    }
  }

  clearKind(kind: string) {
    if (this.current?.kind === kind) this.hide();
  }

  suspend() {
    this.suspended = true;
    this.el.style.visibility = "hidden";
    this.tickerEl.style.visibility = "hidden";
  }

  resume() {
    this.suspended = false;
    this.el.style.visibility = "";
    this.tickerEl.style.visibility = "";
    this.place();
    if (!this.el.hidden) this.replayEnter();
  }

  replayEnter() {
    this.el.classList.remove("is-entering");
    void this.el.offsetWidth;
    this.el.classList.add("is-entering");
  }

  decode(text: string, kind: string) {
    clearInterval(this.decodeTimer);
    if (reducedMotion.matches || !text) {
      this.line.textContent = text;
      return;
    }
    const chars = [...text];
    let done = 0;
    this.onTalk?.(true);
    const step = () => {
      done = Math.min(chars.length, done + 2);
      const head = chars.slice(0, done).join("");
      let tail = "";
      for (let i = done; i < Math.min(chars.length, done + 6); i++) {
        tail +=
          chars[i] === " "
            ? " "
            : NOISE[Math.floor(Math.random() * NOISE.length)];
      }
      this.line.textContent = head + tail;
      if (chars[done - 1] && chars[done - 1] !== " ") this.onChar?.(kind);
      if (done >= chars.length) {
        clearInterval(this.decodeTimer);
        this.line.textContent = text;
        this.onTalk?.(false);
      }
    };
    step();
    this.decodeTimer = setInterval(step, DECODE_STEP_MS);
  }

  setAnchor(
    anchor: { x: number; y: number; top?: number; lean?: number },
    view: { w: number; h: number },
  ) {
    this.anchor = { ...anchor, side: 1 };
    this.view = view;
    this.place();
  }

  place() {
    const {
      x,
      y,
      top: crown = y - 80,
      lean = 0,
    } = this.anchor as { x: number; y: number; top?: number; lean?: number };
    const { w } = this.view;
    const margin = 14;
    const towardLeft = lean ? lean < 0 : x > w / 2;
    if (!this.el.hidden) {
      const pw = this.el.offsetWidth;
      const ph = this.el.offsetHeight;
      let left = towardLeft ? x - pw + 46 : x - 46;
      left = clamp(left, margin, w - pw - margin);
      let top = (crown ?? y - 80) - ph + 14;
      let below = false;
      if (top < margin) {
        top = y + 40;
        below = true;
      }
      if (this.view.h) top = clamp(top, margin, this.view.h - ph - margin);
      this.el.style.transform = `translate3d(${Math.round(left)}px, ${Math.round(top)}px, 0)`;
      this.el.style.setProperty(
        "--tail-x",
        `${clamp(x - left, 24, pw - 24)}px`,
      );
      this.el.dataset.below = below ? "true" : "false";
    }
    if (!this.tickerEl.hidden) {
      const tw = this.tickerEl.offsetWidth;
      const left = clamp(x - tw / 2, margin, w - tw - margin);
      const top = Math.max(
        margin,
        (crown ?? y - 80) - this.tickerEl.offsetHeight - 10,
      );
      this.tickerEl.style.transform = `translate3d(${Math.round(left)}px, ${Math.round(top)}px, 0)`;
    }
  }

  rect() {
    if (this.el.hidden || this.suspended) return null;
    return this.el.getBoundingClientRect();
  }

  setTicker(action: { verb: string; target?: string; error?: boolean } | null) {
    if (!action || this.visible) {
      this.tickerEl.hidden = true;
      return;
    }
    this.tickerVerb.textContent = action.verb;
    this.tickerTarget.textContent = action.target || "";
    this.tickerEl.dataset.error = action.error ? "true" : "false";
    this.tickerEl.hidden = false;
    this.tickerEl.classList.remove("is-flash");
    void this.tickerEl.offsetWidth;
    this.tickerEl.classList.add("is-flash");
    this.place();
  }
}
