import "./styles.css";
import { sampleData } from "./data/sample";
import { store } from "./store";
import { download, $, uid } from "./ui";
import { privacyPage, unlockScreen } from "./views/privacy";
import { accountRowHtml, readTravelerForm, travelerForm, travelerProfile, travelersList } from "./views/travelers";
import { cityRowHtml, flightDetail, flightForm, readFlightForm, readTripForm, travelerRowHtml, TRIP_TABS, tripForm, tripPage, tripsList, type TripTab } from "./views/trips";

const app = $("#app");
const dlg = $<HTMLDialogElement>("#dlg");
let unlockError = "";

const route = () => location.hash.replace(/^#\/?/, "").split("/").map(decodeURIComponent);
const go = (h: string) => (location.hash === h ? render() : (location.hash = h));
const d = () => store.data;
const tripOf = (id?: string) => d().trips.find((t) => t.id === id);

function setNav(section: string) {
  document.querySelectorAll<HTMLAnchorElement>(".topnav a").forEach((a) => {
    const on = a.dataset.s === section;
    a.classList.toggle("on", on);
    on ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current");
  });
}

function render() {
  const [section = "trips", id, sub] = route();
  if (store.locked) {
    setNav("");
    app.innerHTML = unlockScreen(unlockError);
    document.title = "Locked · Waypoint";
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
  } else if (section === "privacy") {
    setNav("privacy");
    html = privacyPage(store.encrypted, store.remembered, { travelers: d().travelers.length, trips: d().trips.length });
    title = "Privacy & data";
  } else {
    setNav("trips");
    const t = tripOf(id);
    if (id === "new") (html = tripForm(d())), (title = "New trip");
    else if (t && sub === "edit") (html = tripForm(d(), t)), (title = `Edit ${t.title}`);
    else if (t) {
      const tab = (TRIP_TABS.some(([k]) => k === sub) ? sub : "overview") as TripTab;
      html = tripPage(d(), t, tab);
      title = t.title;
    } else html = tripsList(d());
  }
  const warn = !store.encrypted && (d().travelers.length || d().trips.length) && section !== "privacy"
    ? `<div class="banner" role="note">🔓 Your data is saved unencrypted in this browser. <a href="#/privacy">Turn on encryption</a></div>` : "";
  app.innerHTML = warn + html;
  document.title = `${title} · Waypoint`;
  updateNightsSum();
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
    case "unlock-form": {
      const pass = String(new FormData(form).get("pass") ?? "");
      const keep = new FormData(form).has("remember");
      const ok = await store.unlock(pass);
      if (ok && keep) await remember(true);
      unlockError = ok ? "" : "That passphrase didn't work.";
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
      const values = readFlightForm(form);
      const fid = form.dataset.id || uid();
      await store.update((data) => {
        const trip = data.trips.find((x) => x.id === t.id)!;
        const i = trip.flights.findIndex((f) => f.id === fid);
        const f = { ...values, id: fid, groupKey: form.dataset.group! };
        i >= 0 ? (trip.flights[i] = f) : trip.flights.push(f);
      });
      dlg.close();
      return rerender();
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
    case "pass-form": {
      const fd = new FormData(form);
      const a = String(fd.get("pass") ?? ""), b = String(fd.get("pass2") ?? "");
      if (a.length < 10) return flash("Use at least 10 characters.");
      if (a !== b) return flash("The two passphrases don't match.");
      await store.setPassphrase(a);
      const kept = !fd.has("remember") || (await remember(true));
      render();
      return kept ? flash("Encryption is on.") : undefined;
    }
  }
});

/* ---------- clicks ---------- */

document.addEventListener("click", async (e) => {
  const el = (e.target as HTMLElement).closest<HTMLElement>("[data-action], [data-flight]");
  if (!el) return;
  const [, id] = route();
  const t = tripOf(id);
  const action = el.dataset.action;
  if (!action && el.dataset.flight && t) return openDialog(flightDetail(d(), t, el.dataset.flight));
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
      return t && openDialog(flightForm(d(), t, el.dataset.group!));
    case "edit-flight": {
      const f = t?.flights.find((x) => x.id === el.dataset.id);
      return t && f && openDialog(flightForm(d(), t, f.groupKey, f));
    }
    case "delete-flight": {
      if (!t || !confirm("Delete this flight option?")) return;
      await store.update((data) => {
        const trip = data.trips.find((x) => x.id === t.id)!;
        trip.flights = trip.flights.filter((f) => f.id !== el.dataset.id);
        for (const k of Object.keys(trip.locks)) if (trip.locks[k] === el.dataset.id) trip.locks[k] = null;
      });
      dlg.close();
      return rerender();
    }
    case "lock": {
      e.stopPropagation();
      const f = t?.flights.find((x) => x.id === el.dataset.id);
      if (!t || !f) return;
      await store.update((data) => {
        const trip = data.trips.find((x) => x.id === t.id)!;
        trip.locks[f.groupKey] = trip.locks[f.groupKey] === f.id ? null : f.id;
      });
      sessionStorage.removeItem(`waypoint:showall:${t.id}:${f.groupKey}`);
      if (dlg.open) dlg.close();
      return rerender();
    }
    case "show-all": {
      if (!t) return;
      const k = `waypoint:showall:${t.id}:${el.dataset.group}`;
      sessionStorage.getItem(k) ? sessionStorage.removeItem(k) : sessionStorage.setItem(k, "1");
      return rerender();
    }
    case "del-todo":
      await store.update((data) => {
        const trip = data.trips.find((x) => x.id === id);
        if (trip) trip.todos = trip.todos.filter((x) => x.id !== el.dataset.id);
      });
      return rerender();
    case "lock-now":
      return store.lock();
    case "remove-pass":
      if (!confirm("Turn off encryption? Your data will be saved unencrypted in this browser.")) return;
      await store.removePassphrase();
      render();
      return flash("Encryption is off.");
    case "export": {
      const stamp = new Date().toISOString().slice(0, 10);
      download(`waypoint-backup-${stamp}${store.encrypted ? "-encrypted" : ""}.waypoint.json`, await store.exportText());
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
    case "wipe":
      if (!confirm("Erase all Waypoint data in this browser? Download a backup first if you want to keep it. This can't be undone.")) return;
      await store.wipe();
      unlockError = "";
      return go("#/trips");
  }
});

document.addEventListener("change", async (e) => {
  const el = e.target as HTMLInputElement;
  const [, id] = route();
  if (el.dataset.action === "todo") {
    await store.update((data) => {
      const x = data.trips.find((t) => t.id === id)?.todos.find((x) => x.id === el.dataset.id);
      if (x) x.done = el.checked;
    });
    return rerender();
  }
  if (el.dataset.action === "remember") {
    if (await remember(el.checked)) flash(el.checked ? "This device will be remembered." : "This device was forgotten.");
    return rerender();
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
    try {
      let data;
      try {
        data = await store.parseBackup(text);
      } catch (err) {
        if ((err as Error).message !== "NEEDS_PASSPHRASE") throw err;
        const pass = prompt("This backup is encrypted. Enter its passphrase:");
        if (!pass) return;
        data = await store.parseBackup(text, pass);
      }
      if (!confirm(`Replace the data in this browser with the backup (${data.travelers.length} travelers, ${data.trips.length} trips)?`)) return;
      await store.replace(data);
      flash("Backup imported.");
      return go("#/trips");
    } catch (err) {
      return flash((err as Error).message.startsWith("Unexpected") ? "That file isn't a Waypoint backup." : (err as Error).message);
    }
  }
});

document.addEventListener("input", (e) => {
  if ((e.target as HTMLInputElement).name === "city_nights") updateNightsSum();
});

document.addEventListener("keydown", (e) => {
  const el = e.target as HTMLElement;
  if ((e.key === "Enter" || e.key === " ") && el.dataset?.flight && !el.dataset.action) {
    e.preventDefault();
    el.click();
  }
});

dlg.addEventListener("click", (e) => {
  if (e.target === dlg) dlg.close();
});

/** Private windows can refuse storage, so say so instead of failing silently. */
async function remember(on: boolean): Promise<boolean> {
  try {
    await store.setRemember(on);
    return true;
  } catch {
    flash("This browser couldn't change that setting.");
    return false;
  }
}

function flash(msg: string) {
  const n = Object.assign(document.createElement("div"), { className: "toast", textContent: msg, role: "status" });
  document.body.append(n);
  setTimeout(() => n.remove(), 2600);
}

for (const ev of ["pointerdown", "keydown"]) addEventListener(ev, () => store.touch(), { passive: true });
store.on(() => {
  if (store.locked) {
    if (dlg.open) dlg.close();
    render();
  }
});
addEventListener("hashchange", () => {
  if (dlg.open) dlg.close();
  render();
  scrollTo(0, 0);
});

await store.load();
if (!location.hash) history.replaceState(null, "", "#/trips");
render();
