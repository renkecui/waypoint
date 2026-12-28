import { expect, test } from "vitest";
import { CITIES } from "../src/data/places";
import { cityScene } from "../src/scenes";

test("every city gets a scene, with no broken numbers and nothing typed by a user in it", () => {
  for (const x of [...CITIES, { name: '"><img src=x onerror=1>', lat: 10 }, { name: "constructor", lat: 0 }, { name: "", lat: 70 }]) {
    const svg = cityScene(x.name, x.lat);
    expect(svg).toMatch(/^<svg class="scene"/);
    expect(svg, x.name).not.toMatch(/NaN|undefined|\[object|onerror/);
  }
});
test("cities have their own scenes", () => {
  const all = ["Seoul", "Shanghai", "Nanjing", "Huangshan", "Guangzhou", "Hong Kong", "Fairbanks", "Tokyo", "Paris", "Rome"].map((x) => cityScene(x, 40));
  expect(new Set(all).size).toBe(all.length);
  expect(cityScene("Seoul, South Korea", 37)).toBe(all[0]);
});
