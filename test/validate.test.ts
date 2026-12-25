import { describe, expect, it } from "vitest";
import { esc } from "../src/ui";
import { appData } from "../src/validate";

describe("imported data is sanitized", () => {
  it("drops wrong types, clamps numbers and trims strings", () => {
    const d = appData({
      travelers: [{ id: "a b<script>", name: "x".repeat(500), color: "red;background:url(x)", homeAirport: "ia<h", accounts: [{ balance: -5, programId: "aa" }, { balance: "1e99" }] }],
      trips: [{ title: 42, startDate: "not a date", cities: "nope", budget: { capPerTicketUsd: Infinity } }],
      extra: "ignored",
    });
    const t = d.travelers[0]!;
    expect(t.id).toBe("abscript");
    expect(t.name.length).toBe(60);
    expect(t.color).toBe("#2f5d7c");
    expect(t.homeAirport).toBe("IAH");
    expect(t.accounts.map((a) => a.balance)).toEqual([0, 1e10]);
    const trip = d.trips[0]!;
    expect(trip.title).toBe("Untitled trip");
    expect(trip.startDate).toBe("");
    expect(trip.cities).toEqual([]);
    expect(trip.budget.capPerTicketUsd).toBe(0);
    expect(Object.keys(d)).toEqual(["version", "travelers", "trips", "shared"]);
  });

  it("escapes HTML when rendering", () => {
    expect(esc(`<img src=x onerror="alert(1)">`)).toBe("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;");
  });

  it("handles garbage input", () => {
    expect(appData(null)).toEqual({ version: 1, travelers: [], trips: [], shared: [] });
    expect(appData("x")).toEqual({ version: 1, travelers: [], trips: [], shared: [] });
  });
});
