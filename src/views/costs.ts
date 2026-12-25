import { costLines, shareOf, sum } from "../costs";
import type { AppData, Trip } from "../model";
import { esc, fmtDate, fmtNum } from "../ui";

const usd = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const pts = (n: number) => (n ? `<small>${fmtNum(Math.round(n))} pts</small>` : "");

/** The trip's costs as a ledger. `who` is a traveler id, or "" for everyone. */
export function costsTab(d: AppData, t: Trip, who = ""): string {
  const { lines: all, undecided } = costLines(t);
  const names = new Map(d.travelers.map((p) => [p.id, p.name]));
  const people = t.travelers.map((x) => x.travelerId);
  const one = people.includes(who) ? who : "";
  const lines = one ? shareOf(all, one) : all;
  const chip = (id: string, label: string, total: number) => `<button data-action="cost-who" data-who="${esc(id)}" aria-pressed="${id === one}"><b>${esc(label)}</b><small>${usd(total)}</small></button>`;
  const filter = people.length ? `<div class="lf" role="group" aria-label="Show costs for">${chip("", "Everyone", sum(all))}${people.map((id) => chip(id, names.get(id) ?? "Traveler", sum(shareOf(all, id)))).join("")}</div>` : "";
  const whose = (ids: string[]) => (!ids.length ? "No one on this trip" : ids.length === people.length && ids.length > 1 ? "Everyone" : ids.map((id) => names.get(id) ?? "Traveler").join(", "));
  const note = undecided.length ? `<p class="muted small">Not counted yet: ${esc(undecided.join(", "))}. There's more than one hotel option, so mark the one you book.</p>` : "";
  if (!lines.length) return `${filter}<div class="empty card"><h2>No costs yet</h2><p class="muted">Locked or booked flights, trains and hotels show up here.</p>${note}</div>`;
  let balance = 0;
  const rows = lines.map((l) => {
    balance += l.usd;
    const date = l.date ? fmtDate(l.date) : "No date", split = one && l.kind === "Hotel" && l.who.length > 1 ? ` · 1/${l.who.length} share` : "";
    return `<tr><td class="ld">${esc(date)}</td><td><b>${esc(l.title)}</b><small><span class="ld-sm">${esc(date)} · </span>${l.kind}${l.detail ? ` · ${esc(l.detail)}` : ""}</small><small>${esc(whose(l.who))}${split} · <span class="${l.booked ? "paid" : ""}">${l.booked ? "Booked" : "Planned"}</span></small></td><td class="n">${usd(l.usd)}${pts(l.points)}</td><td class="n">${usd(balance)}</td></tr>`;
  });
  const booked = lines.filter((l) => l.booked), planned = lines.filter((l) => !l.booked);
  const foot = (label: string, ls: typeof lines, cls = "") => `<tr class="${cls}"><th scope="row" colspan="2">${label}</th><td class="n" colspan="2">${usd(sum(ls))}${pts(ls.reduce((n, l) => n + l.points, 0))}</td></tr>`;
  return `${filter}<div class="card"><table class="ledger"><caption>${esc(one ? `${names.get(one) ?? "Traveler"}'s costs` : "Trip costs")}</caption>
    <thead><tr><th scope="col" class="ld">Date</th><th scope="col">Item</th><th scope="col" class="n">Amount</th><th scope="col" class="n">Running total</th></tr></thead>
    <tbody>${rows.join("")}</tbody>
    <tfoot>${foot("Booked", booked)}${foot("Planned", planned)}${foot("Total", lines, "sum")}</tfoot></table>
    <p class="muted small">Flights and trains are per ticket. Hotels are split evenly between the people staying. Points are listed but not turned into dollars.</p>${note}</div>`;
}
