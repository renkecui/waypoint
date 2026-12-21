import type { ProgramKind } from "../model";

export interface Program {
  id: string;
  name: string;
  kind: ProgramKind;
  /** Official site. Opened in a new tab for the traveler to sign in themselves. */
  url: string;
  color: string;
}

// "Connect" in Waypoint means: keep a record of the account and open the
// program's own site to check it. Waypoint never asks for or stores passwords.
export const PROGRAMS: Program[] = [
  { id: "chase-ur", name: "Chase Ultimate Rewards", kind: "bank", url: "https://www.chase.com/", color: "#1a5aa6" },
  { id: "amex-mr", name: "Amex Membership Rewards", kind: "bank", url: "https://www.americanexpress.com/", color: "#2e77bb" },
  { id: "citi-ty", name: "Citi ThankYou", kind: "bank", url: "https://www.citi.com/", color: "#255be3" },
  { id: "capone", name: "Capital One Miles", kind: "bank", url: "https://www.capitalone.com/", color: "#c8553d" },
  { id: "bilt", name: "Bilt Rewards", kind: "bank", url: "https://www.biltrewards.com/", color: "#4f7a5a" },
  { id: "aa", name: "American AAdvantage", kind: "airline", url: "https://www.aa.com/", color: "#2f5d7c" },
  { id: "ua", name: "United MileagePlus", kind: "airline", url: "https://www.united.com/", color: "#6b5b95" },
  { id: "dl", name: "Delta SkyMiles", kind: "airline", url: "https://www.delta.com/", color: "#a23b5c" },
  { id: "as", name: "Alaska Airlines", kind: "airline", url: "https://www.alaskaair.com/", color: "#2c6e8f" },
  { id: "wn", name: "Southwest Rapid Rewards", kind: "airline", url: "https://www.southwest.com/", color: "#d08a3c" },
  { id: "b6", name: "JetBlue TrueBlue", kind: "airline", url: "https://www.jetblue.com/", color: "#2f5d7c" },
  { id: "ac", name: "Air Canada Aeroplan", kind: "airline", url: "https://www.aircanada.com/", color: "#b8433a" },
  { id: "af", name: "Air France–KLM Flying Blue", kind: "airline", url: "https://www.flyingblue.com/", color: "#2e4f86" },
  { id: "ba", name: "British Airways Club", kind: "airline", url: "https://www.britishairways.com/", color: "#3b4f7a" },
  { id: "cx", name: "Cathay Asia Miles", kind: "airline", url: "https://www.cathaypacific.com/", color: "#2f6f6a" },
  { id: "ke", name: "Korean Air SKYPASS", kind: "airline", url: "https://www.koreanair.com/", color: "#5b8fb9" },
  { id: "nh", name: "ANA Mileage Club", kind: "airline", url: "https://www.ana.co.jp/", color: "#1e3a8a" },
  { id: "sq", name: "Singapore KrisFlyer", kind: "airline", url: "https://www.singaporeair.com/", color: "#c9973b" },
  { id: "br", name: "EVA Air Infinity MileageLands", kind: "airline", url: "https://www.evaair.com/", color: "#3f7d5c" },
  { id: "marriott", name: "Marriott Bonvoy", kind: "hotel", url: "https://www.marriott.com/", color: "#8a5a44" },
  { id: "hilton", name: "Hilton Honors", kind: "hotel", url: "https://www.hilton.com/", color: "#29466b" },
  { id: "hyatt", name: "World of Hyatt", kind: "hotel", url: "https://www.hyatt.com/", color: "#5c4b8a" },
  { id: "ihg", name: "IHG One Rewards", kind: "hotel", url: "https://www.ihg.com/", color: "#b5603a" },
];

export const programById = (id: string) => PROGRAMS.find((p) => p.id === id);
