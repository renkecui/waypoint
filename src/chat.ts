import { CloudError, type Answer } from "./cloud";
import { AI_URL } from "./config";
import { applyEdits, brief, differences, type Difference } from "./edits";
import type { AppData, Trip } from "./model";
import { esc } from "./ui";

/** The chat pop-up: ask for a change in plain English, see what it would do, then apply or cancel it. */
interface Item {
  id: number;
  who: "me" | "it";
  text: string;
  /** A suggestion. It can be applied while the trip is still as it was when asked. */
  edit?: { before: Trip; after: Trip; lines: Difference[]; state: "open" | "applied" | "cancelled" | "undone" };
}
interface Talk { items: Item[]; before: { text: string; message: string }[] }
interface Deps {
  data: () => AppData;
  ask: (body: object) => Promise<Answer>;
  save: (t: Trip) => Promise<void>;
}

const TROUBLE: Record<string, string> = {
  NETWORK: "No connection. Try again.",
  YOUR_LIMIT: "You've used today's requests. They reset at midnight UTC. You can still edit the trip yourself.",
  ALL_USED: "The chat has used up its free allowance for today. You can still edit the trip yourself.",
  TOO_BIG: "This trip is too big for the chat. You can still edit it yourself.",
  SLOW_DOWN: "That was a lot of requests at once. Wait ten minutes, then try again.",
  VERIFY_EMAIL: "Verify your email under Account to use the chat. You can still edit the trip yourself.",
  LOG_IN: "Your login needs a refresh. Reload the page and try again.",
};
const MARK: Record<Difference["kind"], string> = { add: "+", remove: "−", change: "→", note: "!" };
const same = (a: Trip | undefined, b: Trip) => {
  // Turning sharing on or off isn't a change to the plan.
  const plain = (t?: Trip) => JSON.stringify(t && { ...t, shareId: undefined });
  return plain(a) === plain(b);
};

const BUBBLE = `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5h16v11H11l-5 4v-4H4z"/><path d="M8.5 10.5h.01M12 10.5h.01M15.5 10.5h.01"/></svg>`;
const SEND = `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5M5.5 11.5 12 5l6.5 6.5"/></svg>`;

export function startChat(root: HTMLElement, deps: Deps) {
  const talks = new Map<string, Talk>(); // kept until the page closes, never saved
  let trip: string | undefined, open = false, waiting = "", left: number | undefined, next = 1;
  const now = () => deps.data().trips.find((t) => t.id === trip);
  const talk = (id: string) => talks.get(id) ?? (talks.set(id, { items: [], before: [] }), talks.get(id)!);

  root.innerHTML = `<button class="btn chat-open" data-chat="open" aria-expanded="false" aria-controls="chat-box">${BUBBLE}Edit by chat</button>
    <section id="chat-box" class="chat-box" role="dialog" aria-label="Edit by chat" hidden>
      <header><h2>Edit by chat</h2><small id="chat-left"></small><button class="x" data-chat="close" aria-label="Close">✕</button></header>
      <div class="chat-log" id="chat-log" role="log" tabindex="0" aria-label="Messages"></div>
      <form class="chat-form" autocomplete="off"><textarea name="text" rows="1" maxlength="300" required placeholder="Add a night in…" aria-label="What to change" enterkeyhint="send"></textarea><button class="chat-send" type="submit" aria-label="Send">${SEND}</button></form>
    </section>`;
  const box = root.querySelector<HTMLElement>("#chat-box")!, log = root.querySelector<HTMLElement>("#chat-log")!, opener = root.querySelector<HTMLElement>(".chat-open")!;
  const form = root.querySelector("form")!, input = form.querySelector("textarea")!, button = form.querySelector("button")!;

  function editHtml(x: Item): string {
    const e = x.edit!, current = now();
    const list = `<ul class="chat-diff">${e.lines.map((l) => `<li class="${l.kind}"><i aria-hidden="true">${MARK[l.kind]}</i><span>${l.kind === "add" ? `<span class="sr">Add </span>` : l.kind === "remove" ? `<span class="sr">Remove </span>` : ""}${esc(l.text)}</span></li>`).join("")}</ul>`;
    const act = (name: string, label: string, cls = "") => `<button class="btn ${cls}" data-chat="${name}" data-id="${x.id}">${label}</button>`;
    const foot = e.state === "open"
      ? same(current, e.before) ? `<p class="chat-acts">${act("apply", "Apply")}${act("cancel", "Cancel", "ghost")}</p>` : `<p class="muted small">The trip has changed since. Ask again.</p>`
      : e.state === "applied" ? `<p class="chat-acts"><b class="chat-ok">Saved</b>${same(current, e.after) ? act("undo", "Undo", "ghost") : ""}</p>`
      : `<p class="muted small">${e.state === "undone" ? "Undone" : "Cancelled"}</p>`;
    return list + foot;
  }

  function draw(stay = false) {
    const t = now();
    if (!t) return;
    const { items } = talk(t.id), first = t.cities[0]?.name;
    const tries = [first ? `Add a night in ${first}` : "Add 3 nights in Lisbon", "Move the whole trip a week later", "Remind me to check passports"];
    log.innerHTML = (items.length ? "" : `<div class="chat-hello"><p>What would you like to change?</p>${tries.map((s) => `<button data-chat="try">${esc(s)}</button>`).join("")}<small>Your message and trip go to Cloudflare's AI. Traveler names, points balances and notes don't.</small></div>`)
      + items.map((x) => `<div class="msg ${x.who}">${x.text ? `<p>${esc(x.text)}</p>` : ""}${x.edit ? editHtml(x) : ""}</div>`).join("")
      + (waiting === t.id ? `<div class="msg it"><p class="dots3" aria-label="Thinking"><i></i><i></i><i></i></p></div>` : "");
    if (!stay) log.scrollTop = log.scrollHeight;
    root.querySelector("#chat-left")!.textContent = left === undefined ? "" : `${left} left today`;
    button.disabled = !!waiting;
  }

  function toggle(on: boolean) {
    open = on;
    box.hidden = !on;
    opener.hidden = on;
    opener.setAttribute("aria-expanded", String(on));
    if (on) {
      draw();
      input.focus();
    }
  }

  async function send(text: string) {
    const t = now();
    if (!t || waiting || !text) return;
    const mine = talk(t.id), before = structuredClone(t), b = brief(deps.data(), before);
    const say = (x: Omit<Item, "id" | "who">) => mine.items.push({ id: next++, who: "it", ...x });
    // A newer request replaces a suggestion that was never answered.
    for (const x of mine.items) if (x.edit?.state === "open") x.edit.state = "cancelled";
    mine.items.push({ id: next++, who: "me", text });
    waiting = t.id;
    input.value = "";
    grow();
    draw();
    try {
      const r = await deps.ask({ text: b.hide(text).slice(0, 300), trip: b.trip, before: mine.before.map((x) => ({ text: b.hide(x.text).slice(0, 300), message: b.hide(x.message).slice(0, 300) })) });
      if (Number.isFinite(r.left)) left = r.left;
      const message = b.show(r.message);
      let after = before;
      try {
        // Words said earlier count too: "Is it booked?" answered with "yes, the Delta one".
        after = applyEdits(before, r.changes, b, [...mine.before.map((x) => x.text), text].join(" "));
      } catch {
        say({ text: "I couldn't make sense of that. Try saying it another way." });
        return;
      }
      const lines = differences(deps.data(), before, after);
      if (lines.length) {
        say({ text: message, edit: { before, after, lines, state: "open" } });
        mine.before = [];
      } else {
        const reply = message || "That wouldn't change anything on this trip.";
        say({ text: reply });
        mine.before = [...mine.before, { text, message: reply.slice(0, 300) }].slice(-2); // so an answer to a question makes sense
      }
    } catch (err) {
      const code = (err as CloudError).code;
      if (code === "YOUR_LIMIT") left = 0;
      say({ text: TROUBLE[code] ?? "That didn't work. Try again in a moment." });
    } finally {
      waiting = "";
      draw();
    }
  }

  const grow = () => {
    input.style.height = "auto";
    input.style.height = `${Math.min(input.scrollHeight + 2, 120)}px`;
    input.style.overflowY = input.scrollHeight > 118 ? "auto" : "hidden";
  };
  input.addEventListener("input", grow);
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      form.requestSubmit();
    }
  });
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    void send(input.value.trim());
  });
  box.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    toggle(false);
    opener.focus();
  });
  root.addEventListener("click", async (e) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>("[data-chat]");
    if (!el) return;
    const what = el.dataset.chat;
    if (what === "open") return toggle(true);
    if (what === "close") return toggle(false), opener.focus();
    if (what === "try") return (input.value = el.textContent ?? ""), grow(), input.focus();
    const t = now(), x = t && talk(t.id).items.find((i) => i.id === Number(el.dataset.id))?.edit;
    if (!t || !x) return;
    if (what === "cancel") x.state = "cancelled";
    // Checked again here: another device may have changed the trip a moment ago.
    if (what === "apply" && x.state === "open" && same(t, x.before)) {
      x.state = "applied";
      await deps.save({ ...structuredClone(x.after), shareId: t.shareId });
    }
    if (what === "undo" && x.state === "applied" && same(t, x.after)) {
      x.state = "undone";
      await deps.save({ ...structuredClone(x.before), shareId: t.shareId });
    }
    draw(true);
    input.focus({ preventScroll: true });
  });

  // Phones slide the keyboard over the page, so keep the box above it.
  const view = window.visualViewport;
  const lift = () => root.style.setProperty("--kb", `${Math.max(0, Math.round(innerHeight - view!.height - view!.offsetTop))}px`);
  view?.addEventListener("resize", lift);
  view?.addEventListener("scroll", lift);

  return {
    /** Call after every page change with the open trip, or nothing where the chat doesn't belong. */
    show(t?: Trip) {
      const other = t?.id !== trip;
      trip = AI_URL ? t?.id : undefined;
      root.hidden = !trip;
      if (!trip || other) {
        if (open) toggle(false);
      } else if (open) draw(true);
    },
    /** Forgets everything, for when someone logs out. */
    clear() {
      talks.clear();
      left = undefined;
    },
  };
}
