import { PROGRAMS, programById } from "../data/programs";
import { AIRPORTS } from "../data/places";
import type { AppData, LoyaltyAccount, Traveler } from "../model";
import { byStart, esc, fmtNum, fmtRange, mask, PALETTE, today, uid, coverArt, seedOf, cityColor } from "../ui";
import { traveler as cleanTraveler } from "../validate";

export const initials = (name: string) =>
  name.replace(/\(.*?\)/g, "").trim().split(/\s+/).map((w) => w[0] ?? "").join("").slice(0, 2).toUpperCase() || "?";

export const avatar = (t: Traveler | undefined, size = "") =>
  t ? `<span class="av ${size}" style="--c:${esc(t.color)}" title="${esc(t.name)}">${esc(initials(t.name))}</span>` : "";

const programName = (a: LoyaltyAccount) => programById(a.programId)?.name ?? a.customName ?? "Other program";
const programColor = (a: LoyaltyAccount) => programById(a.programId)?.color ?? "#5f6b75";
const total = (t: Traveler) => t.accounts.reduce((n, a) => n + a.balance, 0);

export function travelersList(d: AppData): string {
  return `<section class="page">
    <header class="page-h row-h"><div><p class="kicker">Profiles · ${d.travelers.length}</p><h1 class="display">Travelers</h1></div>
      <a class="btn" href="#/travelers/new">+ Add traveler</a></header>
    ${d.travelers.length === 0 ? `<div class="empty card"><h2>No travelers yet</h2><p class="muted">Add a profile with home airport and points balances.</p><a class="btn" href="#/travelers/new">Add traveler</a></div>` : ""}
    <div class="people">${d.travelers
      .map((p) => {
        const n = d.trips.filter((t) => t.travelers.some((x) => x.travelerId === p.id)).length;
        return `<a class="person" href="#/travelers/${esc(p.id)}" style="--c:${esc(p.color)}">
        ${avatar(p, "s-xl")}
        <div><h2>${esc(p.name)}</h2><p class="muted">Home ${esc(p.homeAirport || "—")}</p></div>
        <dl class="mini"><div><dt>Trips</dt><dd>${n}</dd></div><div><dt>Points</dt><dd>${p.accounts.length ? fmtNum(total(p)) : "—"}</dd></div><div><dt>Programs</dt><dd>${p.accounts.length}</dd></div></dl>
      </a>`;
      })
      .join("")}</div>
  </section>`;
}

export function travelerProfile(d: AppData, p: Traveler): string {
  const trips = d.trips.filter((t) => t.travelers.some((x) => x.travelerId === p.id)).sort(byStart);
  const sum = total(p);
  return `<section class="page">
    <a href="#/travelers" class="back">← Travelers</a>
    <header class="profile-h">
      ${avatar(p, "s-xxl")}
      <div><p class="kicker">Traveler</p><h1 class="display">${esc(p.name)}</h1><p class="muted">Home airport ${esc(p.homeAirport || "not set")}${p.ptoCapDays ? ` · PTO cap ${p.ptoCapDays} days` : ""}</p></div>
      <a class="btn ghost" href="#/travelers/${esc(p.id)}/edit">Edit profile</a>
    </header>
    <div class="card">
      <div class="row-h"><p class="kicker">Loyalty accounts</p><a class="link" href="#/travelers/${esc(p.id)}/edit#accounts">+ Add loyalty account</a></div>
      ${
        p.accounts.length
          ? `<b class="big">${fmtNum(sum)}</b>
        <div class="bar">${p.accounts.map((a) => `<i style="flex:${a.balance || 0.0001};background:${esc(programColor(a))}"></i>`).join("")}</div>
        <div class="accts">${p.accounts
          .map((a) => {
            const pr = programById(a.programId);
            return `<div class="acct"><i class="sw" style="background:${esc(programColor(a))}"></i>
            <div><b>${esc(programName(a))}</b><small class="muted">${esc(pr?.kind ?? "custom")}${a.memberNumber ? ` · ${esc(mask(a.memberNumber))}` : ""}${a.updated ? ` · updated ${esc(a.updated)}` : ""}</small></div>
            <strong>${fmtNum(a.balance)}</strong>
            ${pr ? `<a class="link sm" href="${esc(pr.url)}" target="_blank" rel="noopener noreferrer">Open site ↗</a>` : "<span></span>"}</div>`;
          })
          .join("")}</div>`
          : `<p class="muted">No loyalty accounts yet. Add airline, hotel or credit card programs and their balances.</p>`
      }
    </div>
    <div class="card" style="margin-top:20px"><p class="kicker">Preferences</p>${p.notes ? `<p class="pre">${esc(p.notes)}</p>` : `<p class="muted">None yet.</p>`}</div>
    <h2 class="sec">Trips</h2>
    ${trips.length ? `<div class="trip-row">${trips
      .map((t) => {
        const me = t.travelers.find((x) => x.travelerId === p.id)!;
        return `<a class="trip-mini" href="#/trips/${esc(t.id)}"><div class="trip-art sm">${coverArt(t.cities.map((_, i) => cityColor(i)), seedOf(t.id))}</div>
        <div><h3>${esc(t.title)}</h3><p class="muted">${fmtRange(t.startDate, t.endDate)}</p><p class="small">${esc(me.departFrom || "?")} → … → ${esc(me.returnTo || "?")}</p></div></a>`;
      })
      .join("")}</div>` : `<p class="muted">Not on any trips yet.</p>`}
  </section>`;
}

const airportList = () => `<datalist id="airports">${AIRPORTS.map(([c, n]) => `<option value="${c}">${esc(n)}</option>`).join("")}</datalist>`;

const accountRow = (a?: LoyaltyAccount) => `<div class="arow" data-row="account">
  <input type="hidden" name="acc_id" value="${esc(a?.id ?? uid())}">
  <label><span>Program</span><select name="acc_program" required>
    <optgroup label="Credit card points">${PROGRAMS.filter((p) => p.kind === "bank").map((p) => `<option value="${p.id}" ${a?.programId === p.id ? "selected" : ""}>${esc(p.name)}</option>`).join("")}</optgroup>
    <optgroup label="Airlines">${PROGRAMS.filter((p) => p.kind === "airline").map((p) => `<option value="${p.id}" ${a?.programId === p.id ? "selected" : ""}>${esc(p.name)}</option>`).join("")}</optgroup>
    <optgroup label="Hotels">${PROGRAMS.filter((p) => p.kind === "hotel").map((p) => `<option value="${p.id}" ${a?.programId === p.id ? "selected" : ""}>${esc(p.name)}</option>`).join("")}</optgroup>
    <option value="custom" ${a?.programId === "custom" ? "selected" : ""}>Other…</option>
  </select></label>
  <label><span>Other name</span><input name="acc_custom" maxlength="60" value="${esc(a?.customName ?? "")}" placeholder="If Other"></label>
  <label><span>Balance</span><input name="acc_balance" type="number" min="0" step="1" inputmode="numeric" value="${a?.balance ?? ""}" required></label>
  <label><span>Member # (optional)</span><input name="acc_member" maxlength="40" autocomplete="off" value="${esc(a?.memberNumber ?? "")}"></label>
  <input type="hidden" name="acc_updated" value="${esc(a?.updated ?? today())}">
  <button type="button" class="icon" data-action="remove-row" aria-label="Remove loyalty account">✕</button>
</div>`;

export const accountRowHtml = () => accountRow();

export function travelerForm(p?: Traveler): string {
  const color = p?.color ?? PALETTE[Math.floor(Math.random() * PALETTE.length)]!;
  return `<section class="page narrow">
    <a href="${p ? `#/travelers/${esc(p.id)}` : "#/travelers"}" class="back">← ${p ? esc(p.name) : "Travelers"}</a>
    <h1 class="display">${p ? "Edit traveler" : "New traveler"}</h1>
    <form id="traveler-form" class="form" autocomplete="off" data-id="${esc(p?.id ?? "")}">
      <div class="card">
        <div class="grid2">
          <label><span>Name</span><input name="name" required maxlength="60" value="${esc(p?.name ?? "")}"></label>
          <label><span>Home airport</span><input name="homeAirport" list="airports" maxlength="3" pattern="[A-Za-z]{3}" placeholder="IAH" value="${esc(p?.homeAirport ?? "")}"></label>
          <label><span>PTO cap (days, optional)</span><input name="ptoCapDays" type="number" min="0" max="365" value="${p?.ptoCapDays ?? ""}"></label>
          <label><span>Colour</span><span class="swatches">${PALETTE.map((c) => `<label class="swatch"><input type="radio" name="color" value="${c}" ${c === color ? "checked" : ""}><i style="background:${c}"></i></label>`).join("")}</span></label>
        </div>
        <label><span>Preferences</span><textarea name="notes" rows="3" maxlength="2000">${esc(p?.notes ?? "")}</textarea></label>
      </div>
      <div class="card" id="accounts">
        <div class="row-h"><div><p class="kicker">Loyalty accounts</p><p class="muted small">Track balances for airline, hotel and card programs. Waypoint never asks for passwords: use "Open site" on the profile to sign in on the program's own website.</p></div></div>
        <div id="account-rows">${(p?.accounts ?? []).map((a) => accountRow(a)).join("")}</div>
        <button type="button" class="btn ghost" data-action="add-account">+ Add loyalty account</button>
      </div>
      <div class="form-foot">
        ${p ? `<button type="button" class="btn danger" data-action="delete-traveler" data-id="${esc(p.id)}">Delete traveler</button>` : "<span></span>"}
        <button class="btn" type="submit">Save traveler</button>
      </div>
      ${airportList()}
    </form>
  </section>`;
}

export function readTravelerForm(form: HTMLFormElement, existing?: Traveler): Traveler {
  const fd = new FormData(form);
  const s = (k: string) => String(fd.get(k) ?? "").trim();
  const all = (k: string) => fd.getAll(k).map((v) => String(v).trim());
  const ids = all("acc_id"), progs = all("acc_program"), customs = all("acc_custom"), bals = all("acc_balance"), mems = all("acc_member"), ups = all("acc_updated");
  const accounts = ids.map((id, i) => {
    const prev = existing?.accounts.find((a) => a.id === id);
    const balance = Number(bals[i] || 0);
    return {
      id,
      programId: progs[i] ?? "custom",
      customName: customs[i] || undefined,
      memberNumber: mems[i] || undefined,
      balance,
      updated: prev && prev.balance === balance ? (ups[i] ?? today()) : today(),
    };
  });
  return cleanTraveler({
    id: existing?.id ?? uid(),
    name: s("name"),
    color: s("color"),
    homeAirport: s("homeAirport"),
    ptoCapDays: s("ptoCapDays") || undefined,
    notes: s("notes"),
    accounts,
  });
}
