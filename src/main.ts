import "./styles.css";
import { calendarFile } from "./calendar";
import { startChat } from "./chat";
import { CloudError, sendReset } from "./cloud";
import { configured } from "./config";
import { kindOf, twins } from "./flights";
import { bookRide, companions, lockedWith, lockRide, removeRide, saveRide, type Way } from "./together";
import { saveHotel } from "./hotels";
import { finishGoogle, startGoogle } from "./google";
import { sampleData } from "./data/sample";
import { admit, memberName, newPerson, newShareId, shareCode, shareLink, sharePath } from "./share";
import { store } from "./store";
import { download, $, uid } from "./ui";
import { accountPage, loginPage, mailError, STATUS, type LoginMode, type Mail } from "./views/account";
import { hasPlace, mapUrl, MAX_PLACES, readLink, readPasted, readSavedFile, type Saved } from "./places";
import { cityPage, importForm, placeForm, readPlaceForm, readReview, reviewForm, sortSaved, type Draft } from "./views/city";
import { connectDialog } from "./views/calendar";
import { MORE } from "./views/costs";
import { hotelForm, readHotelForm } from "./views/hotels";
import { accountRowHtml, readTravelerForm, travelerForm, travelerProfile, travelersList } from "./views/travelers";
import type { AppData, Member, Trip } from "./model";
import { isShareId } from "./validate";
import { cityRowHtml, flightDetail, flightForm, invitePage, memberList, readFlightForm, readTripForm, requestDialog, requestList, setKind, setLeg, shareCard, travelerRowHtml, TRIP_TABS, tripForm, tripPage, tripsList, type Standing, type TripTab } from "./views/trips";

const app = $("#app");
const dlg = $<HTMLDialogElement>("#dlg");
let login: { mode: LoginMode; message?: string; email?: string } = { mode: "login" };

/** Where to go after logging in, when someone opened a page that needs an account. */
let after = "#/trips";

// A refresh starts at the top, not where the page was scrolled to.
history.scrollRestoration = "manual";
scrollTo({ top: 0, behavior: "instant" });

/** The page to show. On the owner's side a share link is simply their own trip. */
const route = (): string[] => {
  const r = location.hash.replace(/^#\/?/, "").split("/").map(decodeURIComponent);
  if (r[0] === "shared" && r[1]) r[1] = shareCode(r[1]);
  const own = r[0] === "shared" && d().trips.find((t) => t.shareId && t.shareId === r[1]);
  return own ? ["trips", own.id, ...r.slice(2)] : r;
};
const go = (h: string): unknown => (location.hash === h ? render() : (location.hash = h));
const d = () => store.data;
const tripOf = (id?: string) => d().trips.find((t) => t.id === id);

function setNav(section: string) {
  document.querySelectorAll<HTMLAnchorElement>(".topnav a").forEach((a) => {
    const on = a.dataset.s === section;
    a.classList.toggle("on", on);
    on ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current");
  });
}

function render(): void {
  renderPage();
  const [section, id, sub] = route();
  // Only on trips of your own, and not over a form that has its own Save.
  chat.show(store.user && store.ready && section === "trips" && sub !== "edit" ? tripOf(id) : undefined);
  void loadMembers();
}

/** One city's page, or the trip with one of its tabs open. */
function tripView(data: AppData, t: Trip, sub?: string, part?: string, viewing?: string, as?: string): string {
  const city = sub === "city" && t.cities.find((c) => c.id === part);
  return city ? cityPage(data, t, city, viewing) : tripPage(data, t, tabOf(sub), viewing, as);
}

function renderPage(): void {
  const [section = "trips", id, sub, part] = route();
  document.body.classList.toggle("logged-out", !store.user);
  if (!store.user) {
    if (section !== "login" && section !== "shared") {
      after = id && section !== "account" ? location.hash : "#/trips";
      history.replaceState(null, "", "#/login");
    }
    setNav("");
    app.innerHTML = configured ? loginPage(login.mode, login.message, login.email, section === "shared") : `<p class="loading">Accounts aren't set up yet.</p>`;
    document.title = "Log in · Waypoint";
    return;
  }
  if (section === "login") {
    history.replaceState(null, "", after);
    after = "#/trips";
    return render();
  }
  if (!store.ready) {
    app.innerHTML = store.status === "offline" || store.status === "error"
      ? `<section class="page narrow center"><div class="card lock-card"><p>Couldn't load your trips.</p><button class="btn" data-action="retry">Try again</button></div></section>`
      : `<p class="loading">Loading your trips…</p>`;
    return;
  }
  let html = "", title = "Trips";
  if (section === "travelers") {
    setNav("travelers");
    const p = d().travelers.find((t) => t.id === id);
    if (id === "new") (html = travelerForm()), (title = "New traveler");
    else if (p && sub === "edit") (html = travelerForm(p)), (title = `Edit ${p.name}`);
    else if (p) (html = travelerProfile(d(), p)), (title = p.name);
    else (html = travelersList(d())), (title = "Travelers");
  } else if (section === "account") {
    setNav("account");
    html = accountPage(store.user.email, STATUS[store.status], { travelers: d().travelers.length, trips: d().trips.length }, store.email, mail);
    title = "Account";
  } else if (section === "shared") {
    setNav("trips");
    const v = shared.id === id ? shared.data : undefined;
    if (v) (html = tripView(v, v.trips[0]!, sub, part, id, shared.me ? memberName(v, shared.me) : "")), (title = v.trips[0]!.title);
    else if (shared.id === id && shared.invite) (html = invitePage(shared.invite, shared.changing ? null : shared.me ?? null)), (title = shared.invite.trips[0]!.title);
    else if (shared.id === id && shared.state === "off") html = notice("This link isn't active", "Ask for a new one if you still need to see the trip.", `<a class="btn" href="#/trips">Your trips</a>`);
    else if (shared.id === id && shared.state === "failed") html = notice("Couldn't load the trip", "", `<button class="btn" data-action="retry-share">Try again</button>`);
    else html = `<p class="loading">Loading the trip…</p>`;
    if (shared.id !== id) void loadShared(id!);
  } else {
    setNav("trips");
    const t = tripOf(id);
    if (id === "new") (html = tripForm(d())), (title = "New trip");
    else if (t && sub === "edit") (html = tripForm(d(), t, !store.unsaved)), (title = `${t.title} settings`);
    else if (t) {
      // A shared trip's address is its share link, so copying it from the browser works too.
      if (t.shareId) history.replaceState(null, "", `${sharePath(t.title, t.shareId)}${sub ? `/${sub}` : ""}${sub && part ? `/${part}` : ""}`);
      html = tripView(d(), t, sub, part);
      title = t.title;
    } else if (id) {
      html = notice("This trip isn't in your account", "If someone sent you this link, ask them to open the trip, open Trip settings and send you the link under Sharing instead.", `<a class="btn" href="#/trips">Your trips</a>`);
      title = "Trip not found";
    } else html = tripsList(d(), standing);
  }
  const old = store.oldData()
    ? `<div class="banner" role="note"><span>This browser has trips from before you had an account.</span> <button class="btn" data-action="add-old">Add to my account</button> <button class="btn ghost" data-action="drop-old">Delete them</button></div>` : "";
  if (!keepBar || !swapTab(old + html)) app.innerHTML = old + html;
  document.title = `${title} · Waypoint`;
  updateNightsSum();
}

const tabOf = (s?: string) => (s === "notes" ? "checklist" : TRIP_TABS.some(([k]) => k === s) ? s : "overview") as TripTab;
const notice = (h: string, p: string, action: string) =>
  `<section class="page narrow center"><div class="card lock-card"><h1 class="display sm">${h}</h1>${p ? `<p class="muted">${p}</p>` : ""}${action}</div></section>`;

/* ---------- trips shared by others ---------- */

type Shared = { id?: string; state?: "loading" | "off" | "failed"; invite?: AppData; me?: Member | null; data?: AppData; changing?: boolean };
let shared: Shared = {};

async function loadShared(id: string) {
  if (shared.id !== id) shared = { id, state: "loading" };
  let next: Shared;
  try {
    const r = isShareId(id) ? await store.openShare(id) : null;
    next = r ? { id, invite: r.invite, me: r.me, data: r.trip, changing: r.me && !r.me.confirmed ? shared.changing : undefined } : { id, state: "off" };
  } catch {
    next = shared.invite ? shared : { id, state: "failed" }; // keep showing what we have when offline
  }
  if (shared.id !== id || !store.user) return;
  const view = (x: Shared) => JSON.stringify([x.state, x.invite, x.data, x.me?.traveler, x.me?.confirmed]);
  const changed = view(next) !== view(shared);
  shared = next;
  if (next.state !== "failed") standing.set(id, next.state === "off" ? "off" : standingOf(next.me));
  const t = next.invite?.trips[0];
  if (t) {
    // It joins their trips as soon as they open the link.
    const entry = { id, title: t.title, startDate: t.startDate, endDate: t.endDate };
    if (JSON.stringify(d().shared.find((x) => x.id === id)) !== JSON.stringify(entry))
      await store.update((data) => void (data.shared = [entry, ...data.shared.filter((x) => x.id !== id)]));
  }
  if (next.data) void store.sendFeed(id, next.data, next.data.trips[0]!).catch(() => {});
  if (changed && route()[0] === "shared" && !dlg.open) rerender();
}

const standing = new Map<string, Standing>();
const standingOf = (me?: Member | null): Standing => (!me ? "invited" : me.confirmed ? "confirmed" : "pending");
/** People on each trip this account shares, by share id. */
const members = new Map<string, Member[]>();

/** Checks who asked to join this account's trips, and where its own invitations stand. */
async function refreshPeople() {
  const who = store.user;
  if (!who || !store.ready || store.unsaved) return;
  const state = () => JSON.stringify([[...members], [...standing], store.email === "unverified"]), before = state();
  await store.checkEmail();
  await Promise.all([
    ...d().trips.flatMap((t) => (t.shareId ? [store.members(t.shareId).then((l) => void members.set(t.shareId!, l))] : [])),
    ...d().shared.map((x) => store.membership(x.id).then((m) => void standing.set(x.id, m === undefined ? "off" : standingOf(m)))),
  ].map((p) => p.catch(() => {}))); // offline: keep what we have
  if (store.user !== who) return;
  if (state() !== before && !busy() && route()[0] !== "shared") rerender();
  showMembers();
  void store.sendSharedFeeds(standing);
}

const NO_MAIL: Mail = { sent: false, message: "", wait: false };
let mail = NO_MAIL;
/** Sends the verification email. Firebase limits how often, so the button rests for a minute after each. */
async function verifyEmail() {
  const who = store.user;
  if (!who || mail.wait) return;
  const { sent } = mail, show = (m: Mail) => {
    if (store.user !== who) return;
    mail = m;
    if (route()[0] === "account" && !busy()) rerender();
  };
  show({ sent, message: "Sending…", wait: true });
  try {
    await store.sendVerification();
    show({ sent: true, message: "Email sent. If it isn't there in a few minutes, check your spam folder.", wait: true });
  } catch (err) {
    const code = err instanceof CloudError ? err.code : "";
    show({ sent, message: mailError(code), wait: code === "TOO_MANY_ATTEMPTS_TRY_LATER" });
  }
  if (mail.wait) setTimeout(() => show({ ...mail, wait: false }), 60_000);
}

const asks = () => d().trips.flatMap((trip) => (members.get(trip.shareId ?? "") ?? []).filter((m) => !m.confirmed).map((m) => ({ trip, m })));

/** Accepts someone as this traveler, or changes who an accepted person is. */
async function acceptAs(share: string, m: Member, traveler: string) {
  const as = { ...m, traveler }, name = memberName(d(), as);
  if (!name) return flash("Choose which traveler they are first.");
  try {
    await store.confirm(share, as);
    const going = new Set(d().trips.find((x) => x.shareId === share)?.travelers.map((x) => x.travelerId));
    await store.update((data) => admit(data, share, as));
    // Open settings list who's going; add the new person there too, or Save would take them off again.
    const trip = d().trips.find((x) => x.shareId === share);
    if (trip && document.querySelector<HTMLElement>("#trip-form")?.dataset.id === trip.id)
      for (const x of trip.travelers) if (!going.has(x.travelerId)) $("#tt-rows").insertAdjacentHTML("beforeend", travelerRowHtml(d(), x));
    await store.sync();
    flash(m.confirmed ? `${m.email} is now ${name}.` : `${name} can now see the trip.`);
  } catch (err) {
    flash((err as CloudError).code === "NETWORK" ? "No connection. Try again." : "Something changed on their side. Check it and try again.");
  }
  await refreshPeople();
  drawn.clear(); // put a failed choice back
  showMembers();
}

/** Edits by chat, on the trip that is open. */
const chat = startChat($("#chat"), {
  data: d,
  ask: (body) => store.ask(body),
  save: async (t) => {
    await store.update((data) => void (data.trips[data.trips.findIndex((x) => x.id === t.id)] = t));
    rerender();
  },
});

/** Redraws a list only when it changed, so a choice being made isn't reset. */
const drawn = new Map<string, string>();
function draw(box: Element, html: string) {
  if (drawn.get(box.id) === html && box.querySelector("ul")) return;
  drawn.set(box.id, html);
  box.innerHTML = html;
}

/** Updates the bell and any open list of people. */
function showMembers() {
  const waiting = asks(), bell = $("#bell"), count = $(".count", bell);
  bell.setAttribute("aria-label", `Join requests: ${waiting.length || "none"}`);
  count.hidden = !waiting.length;
  count.textContent = String(waiting.length);
  const open = document.querySelector("#requests");
  if (open) draw(open, requestList(d(), waiting));
  const box = document.querySelector<HTMLElement>("#members"), list = members.get(box?.dataset.share ?? "");
  if (box && list) draw(box, memberList(d(), box.dataset.share!, list));
}

/** Fills in who is on the trip, when its settings are open. */
async function loadMembers() {
  const box = document.querySelector<HTMLElement>("#members"), t = tripOf(route()[1]);
  if (!box || !t?.shareId) return;
  box.dataset.share = t.shareId;
  showMembers();
  try {
    members.set(t.shareId, await store.members(t.shareId));
    showMembers();
  } catch {
    if (!members.has(t.shareId)) box.innerHTML = `<p class="muted">Couldn't load this list.</p>`;
  }
}

const rerender = () => {
  const y = scrollY;
  render();
  scrollTo(0, y);
};

function updateNightsSum() {
  const el = document.getElementById("nights-sum");
  if (!el) return;
  const n = [...document.querySelectorAll<HTMLInputElement>('[name="city_nights"]')].reduce((s, i) => s + Number(i.value || 0), 0);
  el.textContent = `${n} night${n === 1 ? "" : "s"} in total`;
}

function openDialog(html: string) {
  dlg.innerHTML = html;
  if (!dlg.open) dlg.showModal();
}

/* ---------- forms ---------- */

document.addEventListener("submit", async (e) => {
  const form = e.target as HTMLFormElement;
  e.preventDefault();
  const [, id] = route();
  switch (form.id) {
    case "invite-form": {
      const fd = new FormData(form), pick = fd.get("traveler"), button = form.querySelector("button")!;
      if (pick === null || !id) return;
      const name = String(fd.get("name") ?? "").trim();
      if (pick === "new" && !name) return $("[name=name]", form).focus();
      button.disabled = true;
      try {
        await store.join(id, pick === "new" ? newPerson(name) : String(pick));
      } catch (err) {
        button.disabled = false;
        return flash((err as CloudError).code === "NETWORK" ? "No connection. Try again." : "Couldn't send your request. Reload and try again.");
      }
      if (store.email === "unverified") flash("Request sent. Verify your email under Account, so the trip's creator knows it's you.");
      shared.changing = undefined;
      await loadShared(id);
      return rerender();
    }
    case "login-form": {
      const fd = new FormData(form), mode = form.dataset.login as LoginMode;
      const email = String(fd.get("email") ?? "").trim();
      const btn = form.querySelector("button")!;
      btn.disabled = true;
      try {
        if (mode === "reset") {
          await sendReset(email);
          login = { mode: "login", email, message: "If that email has an account, a reset link is on its way." };
        } else {
          await store.logIn(email, String(fd.get("password") ?? ""), mode === "create");
          login = { mode: "login" };
          // The account works either way, and the Account page can send it again.
          if (mode === "create") void verifyEmail().then(() => mail.sent && flash("We emailed you a link to verify your address."));
        }
      } catch (err) {
        login = { mode, email, message: loginError(err) };
      }
      return render();
    }
    case "traveler-form": {
      const existing = d().travelers.find((t) => t.id === form.dataset.id);
      const t = readTravelerForm(form, existing);
      await store.update((data) => {
        const i = data.travelers.findIndex((x) => x.id === t.id);
        i >= 0 ? (data.travelers[i] = t) : data.travelers.push(t);
      });
      return go(`#/travelers/${t.id}`);
    }
    case "trip-form": {
      const existing = tripOf(form.dataset.id);
      const t = readTripForm(form, existing);
      await store.update((data) => {
        const i = data.trips.findIndex((x) => x.id === t.id);
        i >= 0 ? (data.trips[i] = t) : data.trips.unshift(t);
      });
      return go(`#/trips/${t.id}`);
    }
    case "flight-form": {
      const t = tripOf(form.dataset.trip);
      if (!t) return;
      if (!someoneChosen(form)) return;
      const f = readFlightForm(form), way = String(new FormData(form).get("way")) as Way, who = [...form.querySelectorAll<HTMLInputElement>('[name="who"]:checked')].map((x) => x.value);
      const save = (trip: Trip) => saveRide(trip, form.dataset.id || undefined, f, way, who, uid);
      if (!maySave(t, form.dataset.id, save)) return;
      await store.update((data) => save(data.trips.find((x) => x.id === t.id)!));
      dlg.close();
      return rerender();
    }
    case "hotel-form": {
      const t = tripOf(form.dataset.trip);
      if (!t) return;
      if (!someoneChosen(form)) return;
      const h = { ...readHotelForm(form), id: form.dataset.id || uid() };
      const out = $<HTMLInputElement>('[name="checkOut"]', form);
      if (h.checkIn && h.checkOut && h.checkOut <= h.checkIn) {
        out.setCustomValidity("Check out must be after check in.");
        out.reportValidity();
        return;
      }
      await store.update((data) => saveHotel(data.trips.find((x) => x.id === t.id)!, h));
      dlg.close();
      return rerender();
    }
    case "city-notes-form": {
      const notes = String(new FormData(form).get("notes") ?? "");
      await store.update((data) => {
        const c = data.trips.find((x) => x.id === id)?.cities.find((x) => x.id === form.dataset.city);
        if (c) c.notes = notes;
      });
      return flash("Notes saved");
    }
    case "place-form": {
      const t = tripOf(form.dataset.trip), was = t?.places.find((x) => x.id === form.dataset.id);
      const url = $<HTMLInputElement>('[name="url"]', form);
      if (!t) return;
      if (url.value.trim() && !mapUrl(url.value)) {
        url.setCustomValidity("Use a link from Google Maps or Apple Maps.");
        url.reportValidity();
        return;
      }
      if (!was && t.places.length >= MAX_PLACES) return flash(`A trip can have ${MAX_PLACES} places.`);
      const p = { ...readPlaceForm(form, was), id: was?.id ?? uid() };
      await store.update((data) => {
        const list = data.trips.find((x) => x.id === t.id)!.places, i = list.findIndex((x) => x.id === p.id);
        i >= 0 ? (list[i] = p) : list.push(p);
      });
      dlg.close();
      return rerender();
    }
    case "import-form": {
      const t = tripOf(id), fd = new FormData(form), found: { p: Saved; fallback?: string }[] = [], bad: string[] = [];
      if (!t) return;
      for (const f of fd.getAll("files")) {
        if (!(f instanceof File) || !f.name) continue;
        try {
          if (f.size > 20e6) throw new Error("too big");
          found.push(...readSavedFile(f.name, await f.text()).map((p) => ({ p })));
        } catch {
          bad.push(f.name);
        }
      }
      found.push(...readPasted(String(fd.get("text") ?? "")).map((p) => ({ p, fallback: form.dataset.city })));
      if (bad.length) flash(`Couldn't find places in ${bad.join(", ")}.`);
      else if (!found.length) flash("Choose a file or paste some places first.");
      if (!found.length) return;
      const r = sortSaved(t, found.slice(0, 3000));
      drafts = r.drafts;
      return openDialog(reviewForm(t, drafts, r.repeats));
    }
    case "review-form": {
      const t = tripOf(id), { places, missing } = readReview(form, drafts);
      if (!t) return;
      if (missing) {
        missing.closest("details")?.setAttribute("open", "");
        missing.setCustomValidity("Name this place, or leave it out.");
        missing.reportValidity();
        return;
      }
      if (!places.length) return flash("Pick a city for at least one place.");
      const room = MAX_PLACES - t.places.length;
      if (places.length > room) return flash(`A trip can have ${MAX_PLACES} places, so there's room for ${room} more.`);
      let added = 0;
      await store.update((data) => {
        const trip = data.trips.find((x) => x.id === t.id)!;
        // Checked again: the city may have been changed to one that already has it.
        for (const p of places) if (!hasPlace(trip.places, p)) trip.places.push({ ...p, id: uid() }), added++;
      });
      drafts = [];
      dlg.close();
      rerender();
      return flash(`${added} place${added === 1 ? "" : "s"} added.`);
    }
    case "todo-form": {
      const text = String(new FormData(form).get("text") ?? "").trim();
      if (!text) return;
      await store.update((data) => data.trips.find((x) => x.id === id)?.todos.push({ id: uid(), text, done: false }));
      rerender();
      return (document.querySelector<HTMLInputElement>('#todo-form [name="text"]'))?.focus();
    }
    case "notes-form": {
      const notes = String(new FormData(form).get("notes") ?? "");
      await store.update((data) => {
        const t = data.trips.find((x) => x.id === id);
        if (t) t.notes = notes;
      });
      return flash("Notes saved");
    }
  }
});

/** Places read from a file or pasted, waiting to be checked. */
let drafts: Draft[] = [];

/** A shared cost needs at least one person. */
function someoneChosen(form: HTMLFormElement): boolean {
  const boxes = [...form.querySelectorAll<HTMLInputElement>('[name="who"]')].filter((x) => x.offsetParent);
  if (!boxes.length || boxes.some((x) => x.checked)) return true;
  boxes[0]!.setCustomValidity("Choose at least one traveler.");
  boxes[0]!.reportValidity();
  return false;
}

/** Asks first when a change would untick or delete a booked flight other than by the Booked box itself. */
function maySave(t: Trip, id: string | undefined, change: (trip: Trip) => void): boolean {
  const next = structuredClone(t), f = t.flights.find((x) => x.id === id), own = f ? companions(t, f).map((x) => x.id) : [];
  change(next);
  const lost = t.flights.filter((x) => x.booked && !next.flights.some((y) => y.id === x.id && (y.booked || own.includes(y.id))))
    .filter((x) => !t.flights.some((y) => y.id !== x.id && twins(x, y) && next.flights.some((z) => z.id === y.id))); // its double is still there
  return !lost.length || confirm(lost.map((x) => {
    const name = d().travelers.find((p) => x.groupKey.endsWith(`:${p.id}`))?.name, what = `${x.label}${name ? ` for ${name}` : ""}`;
    return own.includes(x.id) ? `${what} is marked as booked. Take them off it anyway?` : `${what} is marked as booked. Switch to this one instead?`;
  }).join("\n"));
}

/* ---------- clicks ---------- */

document.addEventListener("click", async (e) => {
  const el = (e.target as HTMLElement).closest<HTMLElement>("[data-action], [data-flight]");
  if (!el) return;
  const [, id] = route();
  const t = tripOf(id);
  const action = el.dataset.action;
  const viewing = route()[0] === "shared" ? shared.data : undefined;
  if (!action && el.dataset.flight) {
    if (viewing) return openDialog(flightDetail(viewing, viewing.trips[0]!, el.dataset.flight, true));
    return t && openDialog(flightDetail(d(), t, el.dataset.flight));
  }
  switch (action) {
    case "close":
      return dlg.close();
    case "remove-row":
      el.closest("[data-row]")?.remove();
      return updateNightsSum();
    case "row-up":
    case "row-down": {
      const row = el.closest("[data-row]");
      const sib = action === "row-up" ? row?.previousElementSibling : row?.nextElementSibling;
      if (row && sib) action === "row-up" ? sib.before(row) : sib.after(row);
      return;
    }
    case "add-account":
      return $("#account-rows").insertAdjacentHTML("beforeend", accountRowHtml());
    case "add-city":
      $("#city-rows").insertAdjacentHTML("beforeend", cityRowHtml());
      return updateNightsSum();
    case "add-tt":
      return $("#tt-rows").insertAdjacentHTML("beforeend", travelerRowHtml(d()));
    case "delete-traveler": {
      const p = d().travelers.find((x) => x.id === el.dataset.id);
      if (!p || !confirm(`Delete ${p.name}? They'll be removed from all trips. This can't be undone.`)) return;
      await store.update((data) => {
        data.travelers = data.travelers.filter((x) => x.id !== p.id);
        for (const trip of data.trips) {
          trip.travelers = trip.travelers.filter((x) => x.travelerId !== p.id);
          trip.flights = trip.flights.filter((f) => !f.groupKey.endsWith(`:${p.id}`));
        }
      });
      return go("#/travelers");
    }
    case "delete-trip": {
      const trip = tripOf(el.dataset.id);
      if (!trip || !confirm(`Delete "${trip.title}"? This can't be undone.`)) return;
      await store.update((data) => void (data.trips = data.trips.filter((x) => x.id !== trip.id)));
      return go("#/trips");
    }
    case "add-flight":
      return t && openDialog(flightForm(d(), t, el.dataset.group));
    case "edit-flight": {
      const f = t?.flights.find((x) => x.id === el.dataset.id);
      return t && f && openDialog(flightForm(d(), t, f.groupKey, f));
    }
    case "delete-flight": {
      const f = t?.flights.find((x) => x.id === el.dataset.id);
      if (!t || !f) return;
      if (!confirm(`Delete this ${kindOf(f)}${companions(t, f).length > 1 ? " for everyone on it" : ""}?`)) return;
      await store.update((data) => removeRide(data.trips.find((x) => x.id === t.id)!, f));
      dlg.close();
      return rerender();
    }
    case "cost-who": {
      const shown = viewing?.trips[0] ?? t, who = el.dataset.who!;
      if (!shown) return;
      sessionStorage.setItem(`waypoint:costs:${shown.id}`, who);
      sessionStorage.removeItem(`waypoint:costs-more:${shown.id}`);
      rerender();
      return [...document.querySelectorAll<HTMLElement>('[data-action="cost-who"]')].find((x) => x.dataset.who === who)?.focus();
    }
    case "cost-more":
    case "cost-less": {
      const shown = viewing?.trips[0] ?? t;
      if (!shown) return;
      const k = `waypoint:costs-more:${shown.id}`;
      action === "cost-more" ? sessionStorage.setItem(k, String(Number(sessionStorage.getItem(k)) + MORE)) : sessionStorage.removeItem(k);
      rerender();
      document.querySelector<HTMLElement>(".l-more button")?.focus({ preventScroll: true });
      if (action === "cost-more") return;
      // Back to the top of the section, just under the bars that stay on screen.
      const bars = document.querySelector<HTMLElement>(".subtabs")!, under = parseFloat(getComputedStyle(bars).top) + bars.offsetHeight + 16;
      const top = document.querySelector(".ledger")!.closest(".card")!.getBoundingClientRect().top;
      if (top < under) scrollTo({ top: scrollY + top - under, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
      return;
    }
    case "cal-day": {
      const shown = viewing?.trips[0] ?? t, day = el.dataset.day!;
      if (!shown) return;
      sessionStorage.setItem(`waypoint:day:${shown.id}`, day);
      rerender();
      return document.querySelector<HTMLElement>(`[data-action="cal-day"][data-day="${day}"]`)?.focus({ preventScroll: true });
    }
    case "cal-connect":
    case "cal-on":
    case "cal-off":
    case "cal-copy":
    case "cal-file": {
      const data = viewing ?? d(), shown = viewing?.trips[0] ?? t, key = viewing ? shared.id! : t?.id;
      if (!shown || !key) return;
      const show = () => openDialog(connectDialog(shown, store.feed(key), !!viewing));
      if (action === "cal-connect") return show();
      if (action === "cal-file") return download(`${shown.title.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || "trip"}.ics`, calendarFile(data, shown), "text/calendar");
      if (action === "cal-copy") {
        try {
          await navigator.clipboard.writeText(store.feed(key) ?? "");
          return flash("Link copied to clipboard");
        } catch {
          return flash("Couldn't copy the link.");
        }
      }
      if (action === "cal-off") {
        if (!confirm("Turn off this link? Calendars that use it stop getting updates.")) return;
        const done = await store.stopFeed(key);
        if (dlg.open) show();
        return flash(done ? "The link is off." : "The link stops working once you're back online.");
      }
      (el as HTMLButtonElement).disabled = true;
      try {
        await store.startFeed(key, data, shown);
      } catch (err) {
        (el as HTMLButtonElement).disabled = false;
        const code = (err as CloudError).code;
        return flash(code === "NETWORK" ? "No connection. Try again." : code === "YOUR_LIMIT" || code === "ALL_USED" ? "Too many calendar updates today. Try again tomorrow." : "Couldn't make the link. Try again.");
      }
      return dlg.open ? show() : undefined;
    }
    case "add-place":
      return t && openDialog(placeForm(t, el.dataset.city ?? "", el.dataset.kind === "eat" ? "eat" : "do"));
    case "edit-place": {
      const p = t?.places.find((x) => x.id === el.dataset.id);
      return t && p && openDialog(placeForm(t, p.cityId, p.kind, p));
    }
    case "delete-place": {
      if (!t || !confirm("Delete this place?")) return;
      await store.update((data) => {
        const trip = data.trips.find((x) => x.id === t.id)!;
        trip.places = trip.places.filter((x) => x.id !== el.dataset.id);
      });
      dlg.close();
      return rerender();
    }
    case "import-places":
      return t && openDialog(importForm(el.dataset.city ?? (route()[2] === "city" ? route()[3] : "")));
    case "add-hotel":
      return t && openDialog(hotelForm(d(), t, el.dataset.city));
    case "edit-hotel": {
      const h = t?.hotels.find((x) => x.id === el.dataset.id);
      return t && h && openDialog(hotelForm(d(), t, h.cityId, h));
    }
    case "delete-hotel": {
      if (!t || !confirm("Delete this hotel?")) return;
      await store.update((data) => {
        const trip = data.trips.find((x) => x.id === t.id)!;
        trip.hotels = trip.hotels.filter((x) => x.id !== el.dataset.id);
      });
      dlg.close();
      return rerender();
    }
    case "lock": {
      e.stopPropagation();
      const f = t?.flights.find((x) => x.id === el.dataset.id);
      if (!t || !f || !maySave(t, f.id, (trip) => lockRide(trip, f))) return;
      const keys = lockedWith(t, f).map((x) => x.groupKey);
      await store.update((data) => lockRide(data.trips.find((x) => x.id === t.id)!, f));
      for (const k of keys) sessionStorage.removeItem(`waypoint:showall:${t.id}:${k}`);
      if (dlg.open) dlg.close();
      return rerender();
    }
    case "show-all": {
      const shown = viewing?.trips[0] ?? t;
      if (!shown) return;
      const k = `waypoint:showall:${shown.id}:${el.dataset.group}`;
      sessionStorage.getItem(k) ? sessionStorage.removeItem(k) : sessionStorage.setItem(k, "1");
      return rerender();
    }
    case "del-todo":
      await store.update((data) => {
        const trip = data.trips.find((x) => x.id === id);
        if (trip) trip.todos = trip.todos.filter((x) => x.id !== el.dataset.id);
      });
      return rerender();
    case "go-city": {
      const card = document.getElementById(`city-${el.dataset.n}`);
      if (!card) return;
      const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
      card.scrollIntoView({ behavior: still ? "auto" : "smooth", block: "start" });
      card.focus({ preventScroll: true });
      card.classList.remove("found");
      void card.offsetWidth; // restart the highlight when the same city is tapped again
      return card.classList.add("found");
    }
    case "share-on":
    case "share-off": {
      if (!t) return;
      const on = action === "share-on";
      if (!on && !confirm("Stop sharing? The link will stop working for everyone who has it.")) return;
      if (!on) history.replaceState(null, "", `#/trips/${t.id}/edit`);
      await store.update((data) => void (data.trips.find((x) => x.id === t.id)!.shareId = on ? newShareId() : undefined));
      await store.sync();
      // Only this card: the form below may have changes that aren't saved yet.
      const card = document.querySelector("#sharing"), now = tripOf(t.id);
      if (card && now) card.outerHTML = shareCard(now, !store.unsaved);
      void loadMembers();
      if (on) return;
      return flash(store.unsaved ? "The link stops working once you're back online." : "Sharing is off.");
    }
    case "share-copy": {
      if (!t?.shareId) return;
      try {
        await navigator.clipboard.writeText(shareLink(t.title, t.shareId));
        flash("Link copied to clipboard");
      } catch {
        $<HTMLInputElement>("#share-link").select();
        flash("Couldn't copy it. The link is selected, so copy it yourself.");
      }
      return;
    }
    case "forget-share":
      if (standing.get(el.dataset.id!) !== "off" && !confirm("Remove this trip from your list? You'd need the link and the creator's OK to get it back.")) return;
      try {
        await store.leave(el.dataset.id!);
      } catch {
        return flash("Couldn't remove it. Check your internet and try again.");
      }
      if (shared.id === el.dataset.id) shared = {};
      standing.delete(el.dataset.id!);
      await store.update((data) => void (data.shared = data.shared.filter((x) => x.id !== el.dataset.id)));
      return rerender();
    case "invite-change":
      shared.changing = true;
      return render();
    case "requests":
      openDialog(requestDialog(requestList(d(), asks())));
      return refreshPeople();
    case "member-ok":
    case "member-no": {
      const share = el.dataset.share!, m = members.get(share)?.find((x) => x.uid === el.dataset.uid);
      if (!m) return;
      if (action === "member-no" && m.confirmed && !confirm(`Remove ${m.email}? They won't be able to see the trip anymore.`)) return;
      if (action === "member-ok") return acceptAs(share, m, el.closest("li")!.querySelector("select")!.value);
      try {
        await store.remove(share, m.uid);
        flash( m.confirmed ? "Removed." : "Declined.");
      } catch (err) {
        flash((err as CloudError).code === "NETWORK" ? "No connection. Try again." : "Their answer changed. Check it and try again.");
      }
      await refreshPeople();
      return;
    }
    case "retry-share":
      shared = {};
      return render();
    case "google":
      return startGoogle(route()[0] === "login" ? after : location.hash);
    case "login-mode":
      login = { mode: el.dataset.modeTo as LoginMode, email: document.querySelector<HTMLInputElement>('#login-form [name="email"]')?.value };
      return render();
    case "retry":
      store.status = "synced";
      render();
      await store.sync();
      return render();
    case "log-out": {
      const button = el as HTMLButtonElement;
      button.disabled = true;
      if (store.unsaved) await store.sync();
      const stay = () => void (button.disabled = false);
      if (store.unsaved && !confirm("Some changes haven't been saved to your account yet and would be lost. Log out anyway?")) return stay();
      const up = await store.finishDrops();
      const which = up === 1 ? "A calendar link you turned off may still work" : `${up} calendar links you turned off may still work`;
      if (up && !confirm(`${which}, because Waypoint couldn't reach the calendar service. It will try again the next time you log in to this account in this browser. Log out anyway?`)) return stay();
      history.replaceState(null, "", "#/login");
      return store.logOut();
    }
    case "verify-email":
      return verifyEmail();
    case "delete-account": {
      if (!confirm("Delete your account and all its trips, on every device? Download a backup first if you want to keep them. This can't be undone.")) return;
      const button = el as HTMLButtonElement;
      button.disabled = true;
      try {
        await store.deleteAccount();
      } catch (err) {
        button.disabled = false;
        const code = (err as CloudError).code;
        void refreshPeople(); // turns links for trips others share on again
        if (code === "LINKS_UP") return alert("Your account wasn't deleted, because a calendar link couldn't be turned off and would have stayed public. Check your internet and try again.");
        flash(code === "CREDENTIAL_TOO_OLD_LOGIN_AGAIN" ? "Log out and back in, then try again." : "Couldn't delete the account. Try again.");
      }
      return;
    }
    case "add-old": {
      const text = store.oldData();
      if (!text || !(await addBackup(text))) return;
      await store.sync();
      // Only clear the old copy once the account has it.
      if (!store.unsaved) store.removeOldData();
      return render();
    }
    case "drop-old":
      if (!confirm("Delete the older trips saved in this browser? This can't be undone.")) return;
      store.removeOldData();
      return render();
    case "export": {
      const stamp = new Date().toISOString().slice(0, 10);
      download(`waypoint-backup-${stamp}.waypoint.json`, store.exportText());
      return;
    }
    case "load-sample":
      if (d().trips.length && !confirm("Add the sample trip and two sample travelers to your data?")) return;
      await store.update((data) => {
        const s = sampleData();
        data.travelers.push(...s.travelers);
        data.trips.unshift(...s.trips);
      });
      return go("#/trips");
  }
});

document.addEventListener("change", async (e) => {
  const el = e.target as HTMLInputElement;
  const [, id] = route();
  // Saved on leaving the box, so ticking the checklist next to it can't lose what was typed.
  if (el.matches("#notes-form textarea"))
    return void (await store.update((data) => {
      const t = data.trips.find((x) => x.id === id);
      if (t) t.notes = el.value;
    }));
  if (el.dataset.action === "todo") {
    await store.update((data) => {
      const x = data.trips.find((t) => t.id === id)?.todos.find((x) => x.id === el.dataset.id);
      if (x) x.done = el.checked;
    });
    return rerender();
  }
  if (el.dataset.action === "booked") {
    const t = tripOf(id), f = t?.flights.find((x) => x.id === el.dataset.id), on = el.checked;
    if (!t || !f) return;
    if (on && !maySave(t, f.id, (trip) => bookRide(trip, f, on))) return void (el.checked = false);
    await store.update((data) => bookRide(data.trips.find((x) => x.id === t.id)!, f, on));
    rerender();
    if (el.dataset.where === "detail") openDialog(flightDetail(d(), tripOf(t.id)!, f.id));
    return [...document.querySelectorAll<HTMLElement>(`[data-action="booked"][data-where="${el.dataset.where}"]`)].find((x) => x.dataset.id === f.id)?.focus();
  }
  if (el.dataset.action === "place-done") {
    await store.update((data) => {
      const p = data.trips.find((x) => x.id === id)?.places.find((x) => x.id === el.dataset.id);
      if (p) p.done = el.checked || undefined;
    });
    rerender();
    return [...document.querySelectorAll<HTMLElement>('[data-action="place-done"]')].find((x) => x.dataset.id === el.dataset.id)?.focus();
  }
  if (el.dataset.action === "hotel-booked") {
    await store.update((data) => {
      const h = data.trips.find((x) => x.id === id)?.hotels.find((x) => x.id === el.dataset.id);
      if (h) h.booked = el.checked || undefined;
    });
    rerender();
    return [...document.querySelectorAll<HTMLElement>('[data-action="hotel-booked"]')].find((x) => x.dataset.id === el.dataset.id)?.focus();
  }
  if (el.dataset.action === "pick-stay") {
    const form = el.closest("form")!, to = (el as unknown as HTMLSelectElement).selectedOptions[0]!.dataset;
    if (form.dataset.id) return; // an existing stay keeps its dates
    const out = $<HTMLInputElement>('[name="checkOut"]', form);
    $<HTMLInputElement>('[name="checkIn"]', form).value = to.in ?? "";
    out.value = to.out ?? "";
    out.setCustomValidity("");
  }
  if (el.dataset.action === "pick-kind") return setKind(el.closest("form")!, el.value === "train");
  if (el.dataset.action === "pick-leg") return setLeg(el.closest("form")!);
  if (el.name === "who" && el.closest("#flight-form")) return setLeg(el.closest("form")!, true);
  if (el.dataset.action === "member-as") {
    // Before accepting it's just a choice; the Accept button uses it.
    const share = el.dataset.share!, m = members.get(share)?.find((x) => x.uid === el.dataset.uid);
    if (m?.confirmed) await acceptAs(share, m, el.value);
    return;
  }
  if (el.dataset.action === "pick-traveler") {
    const home = (el as unknown as HTMLSelectElement).selectedOptions[0]?.dataset.home ?? "";
    const row = el.closest("[data-row]");
    row?.querySelectorAll<HTMLInputElement>('[name="tt_from"], [name="tt_to"]').forEach((i) => (i.value = home));
  }
  if (el.name === "mode") {
    document.querySelectorAll<HTMLElement>("[data-mode]").forEach((s) => (s.hidden = s.dataset.mode !== el.value));
  }
  if (el.dataset.action === "import" && el.files?.[0]) {
    const text = await el.files[0].text();
    el.value = "";
    if (await addBackup(text)) go("#/trips");
  }
});

document.addEventListener("input", (e) => {
  const field = e.target as HTMLInputElement, form = field.closest?.("form");
  if (form?.id === "review-form") field.setCustomValidity("");
  if (form?.id === "place-form" && field.name === "url") {
    field.setCustomValidity("");
    const name = $<HTMLInputElement>('[name="name"]', form);
    if (!name.value) name.value = readLink(field.value).name?.slice(0, 120) ?? "";
  }
  if (field.name === "who") (e.target as HTMLElement).closest("fieldset")!.querySelectorAll("input").forEach((x) => x.setCustomValidity(""));
  // Changing either date clears the "check out must be after check in" message.
  const dates = (e.target as HTMLElement).closest<HTMLFormElement>("#hotel-form");
  if (dates) $<HTMLInputElement>('[name="checkOut"]', dates).setCustomValidity("");
  if ((e.target as HTMLInputElement).name === "city_nights") updateNightsSum();
});

document.addEventListener("keydown", (e) => {
  const el = e.target as HTMLElement;
  if ((e.key === "Enter" || e.key === " ") && ((el.dataset?.flight && !el.dataset.action) || el.matches?.("g[data-action], #share-link"))) {
    e.preventDefault();
    el.dispatchEvent(new MouseEvent("click", { bubbles: true })); // SVG elements have no click()
  }
});

dlg.addEventListener("click", (e) => {
  if (e.target === dlg) dlg.close();
});

async function addBackup(text: string): Promise<boolean> {
  try {
    const n = await store.add(store.parseBackup(text));
    flash(n ? `Added ${n} trip${n === 1 ? "" : "s"}.` : "You already have all of these trips.");
    return true;
  } catch (err) {
    flash(err instanceof SyntaxError ? "That file isn't a Waypoint backup." : (err as Error).message);
    return false;
  }
}

function loginError(err: unknown): string {
  switch (err instanceof CloudError ? err.code : "") {
    case "INVALID_LOGIN_CREDENTIALS":
    case "EMAIL_NOT_FOUND":
    case "INVALID_PASSWORD":
      return "That email and password don't match an account.";
    case "INVALID_EMAIL":
      return "Check the email address.";
    case "EMAIL_EXISTS":
      return "That email already has an account. Log in instead.";
    case "WEAK_PASSWORD":
    case "PASSWORD_DOES_NOT_MEET_REQUIREMENTS":
      return "Choose a longer password.";
    case "TOO_MANY_ATTEMPTS_TRY_LATER":
      return "Too many tries. Wait a few minutes, or reset your password.";
    case "USER_DISABLED":
      return "This account is turned off.";
    case "ADMIN_ONLY_OPERATION":
    case "OPERATION_NOT_ALLOWED":
      return "New accounts are turned off on this site.";
    case "NETWORK":
      return "No connection. Check your internet and try again.";
    default:
      return "Something went wrong. Try again.";
  }
}

function flash(msg: string) {
  const n = Object.assign(document.createElement("div"), { className: "toast", textContent: msg, role: "status" });
  document.body.append(n);
  // Above an open pop-up, which would otherwise cover it.
  if ("popover" in n) {
    n.popover = "manual";
    n.showPopover();
  }
  setTimeout(() => n.remove(), Math.max(2600, msg.length * 70));
}

/** Don't redraw over a form someone is filling in; the next page they open shows the update. */
const busy = () => {
  const [, id, sub] = route();
  return dlg.open || id === "new" || sub === "edit" || !!document.activeElement?.matches("#app input, #app textarea, #app select");
};
store.listen(
  () => {
    if (!store.user) {
      shared = {};
      mail = NO_MAIL;
      chat.clear();
      members.clear();
      standing.clear();
      showMembers();
      if (dlg.open) dlg.close();
      render();
    } else if (!busy() || app.querySelector(".loading")) rerender();
    void refreshPeople();
  },
  () => {
    const el = document.getElementById("sync-status");
    if (el) el.textContent = STATUS[store.status];
    if (store.user && !store.ready && store.status !== "saving") render();
  },
);
// Tabs, buttons and cards are links underneath. Keep them from being dragged off, or copied from the right-click or long-press menu.
for (const kind of ["dragstart", "contextmenu"])
  document.addEventListener(kind, (e) => {
    if (e.target instanceof Element && e.target.closest('a[href^="#"], a.btn, .maps a')) e.preventDefault();
  });
// Focus put back after a redraw looks like keyboard focus to the browser, so note what was really used.
document.addEventListener("pointerdown", () => document.documentElement.classList.add("pointer"), true);
document.addEventListener("keydown", () => document.documentElement.classList.remove("pointer"), true);
addEventListener("online", () => void store.sync());
document.addEventListener("visibilitychange", () => {
  if (document.hidden) return;
  void store.sync();
  checkShares();
});
function checkShares() {
  const [section, id] = route();
  if (store.ready && section === "shared" && id) void loadShared(id);
  void refreshPeople();
}
// Answers from the other side show up without a reload.
setInterval(() => {
  const waiting = route()[0] === "shared" && !shared.data;
  if (!document.hidden && store.user && (waiting || d().trips.some((t) => t.shareId) || (route()[0] === "account" && store.email === "unverified"))) checkShares();
}, 30_000);
/** The calendar opens on its usual day, not the one picked last time. */
const forgetDays = () => Object.keys(sessionStorage).forEach((k) => k.startsWith("waypoint:day:") && sessionStorage.removeItem(k));
forgetDays();
addEventListener("hashchange", () => {
  if (dlg.open) dlg.close();
  forgetDays();
  const base = tabsAt()?.trip.replace(/\/overview$/, ""), [path, tab, more] = [location.hash.slice(0, base?.length), ...location.hash.slice(base?.length).split("/").slice(1)];
  if (!base || path !== base || more || (tab && !TRIP_TABS.some(([k]) => k === tab))) {
    render();
    return scrollTo({ top: 0, behavior: "instant" });
  }
  const from = tabsAt()!, y = scrollY;
  keepBar = true;
  render();
  keepBar = false;
  const to = tabsAt();
  if (!to) return;
  scrollTo({ top: 0, behavior: "instant" });
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const by = Math.max(0, from.sticks - y) - to.sticks;
  if (Math.abs(by) > 1) resizeBanner(by);
  cascade();
});

/** True while going from one of a trip's tabs to another: the header and the tab bar then stay as they are. */
let keepBar = false;

/** Puts in only what differs between two tabs of a trip: the content, and the banner when it changes size. */
function swapTab(html: string): boolean {
  const next = document.createElement("template");
  next.innerHTML = html;
  const part = (root: ParentNode, sel: string) => root.querySelector<HTMLElement>(sel);
  const [hero, nav, body] = [".trip-hero", ".subtabs", ".tab-body"].map((x) => [part(app, x), part(next.content, x)] as const);
  if (!hero![0] || !hero![1] || !nav![0] || !nav![1] || !body![0] || !body![1]) return false;
  if (hero![0].className !== hero![1].className) hero![0].replaceWith(hero![1]);
  body![0].replaceWith(body![1]);
  const links = nav![1].querySelectorAll("a");
  nav![0].querySelectorAll("a").forEach((a, i) => {
    a.className = links[i]!.className;
    links[i]!.hasAttribute("aria-current") ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current");
  });
  return true;
}

const EASE = "cubic-bezier(.3, 0, .2, 1)";

/** Grows or shrinks the banner, the tab bar moving with it, instead of jumping. `by`: how much more of it was showing before. */
function resizeBanner(by: number) {
  const hero = document.querySelector<HTMLElement>(".trip-hero")!, h = hero.offsetHeight, root = document.documentElement;
  root.classList.add("resizing"); // or the browser scrolls to make up for the change
  const slide = hero.animate([{ height: `${Math.max(0, h + by)}px`, minHeight: 0 }, { height: `${h}px`, minHeight: 0 }], { duration: 600, easing: EASE });
  slide.onfinish = slide.oncancel = () => root.classList.remove("resizing");
}

/** The new tab's cards rise into place one after another. */
function cascade() {
  const parts = (el: Element): Element[] => (el.matches(".tab-body, .ov, .cities, .cal-2, .people, .tickets, .groups, .two, .notes-side") ? [...el.children].flatMap(parts) : [el]);
  const seen = parts(document.querySelector(".tab-body")!).filter((el) => {
    const r = el.getBoundingClientRect();
    return r.bottom > 0 && r.top < innerHeight + 480; // a shrinking banner brings more into view
  });
  seen.forEach((el, i) =>
    el.animate([{ opacity: 0, transform: "translateY(24px)" }, { opacity: 1, transform: "none" }], { duration: 600, delay: Math.min(i, 7) * 140, easing: EASE, fill: "backwards" }));
}

/** On a trip's tabs: which trip, and how far down the page its tab bar starts sticking to the top. */
function tabsAt() {
  const hero = document.querySelector(".trip-hero"), trip = document.querySelector(".subtabs a")?.getAttribute("href");
  return hero && trip ? { trip, sticks: hero.getBoundingClientRect().bottom + scrollY - document.querySelector<HTMLElement>(".top")!.offsetHeight } : null;
}

const back = await finishGoogle();
if (back && "token" in back) {
  try {
    await store.logInWithGoogle(back);
  } catch (err) {
    login = { mode: "login", message: loginError(err) };
  }
} else {
  if (back) login = { mode: "login", message: back.error === "cancelled" ? "Google login was cancelled." : "Google login didn't work. Try again." };
  store.load();
}
if (!location.hash) history.replaceState(null, "", store.user ? "#/trips" : "#/login");
render();
void refreshPeople();
