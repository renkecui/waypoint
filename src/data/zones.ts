import { CITIES } from "./places";

/** Time zones of common airports, so calendars can show flights at the right moment. */
const AIRPORTS: Record<string, string> = {
  "America/New_York": "ATL BOS BUF BWI CLE CLT CMH CVG DCA DTW EWR FLL IAD IND JAX JFK LGA MCO MIA PBI PHL PIT RDU RSW SDF TPA",
  "America/Chicago": "AUS BNA DAL DFW HOU IAH MCI MDW MEM MKE MSP MSY OKC OMA ORD SAT STL TUL",
  "America/Denver": "ABQ BOI BZN COS DEN ELP JAC SLC",
  "America/Phoenix": "PHX TUS",
  "America/Los_Angeles": "BUR GEG LAS LAX LGB OAK ONT PDX PSP RNO SAN SEA SFO SJC SMF SNA",
  "America/Anchorage": "ANC FAI JNU KTN SIT",
  "Pacific/Honolulu": "HNL ITO KOA LIH OGG",
  "America/Vancouver": "YVR YYJ", "America/Edmonton": "YEG YYC", "America/Winnipeg": "YWG", "America/Toronto": "YOW YTZ YUL YYZ", "America/Halifax": "YHZ",
  "America/Mexico_City": "GDL MEX MTY", "America/Cancun": "CUN", "America/Puerto_Rico": "SJU", "America/Panama": "PTY", "America/Costa_Rica": "SJO LIR",
  "America/Bogota": "BOG CTG MDE", "America/Lima": "CUZ LIM", "America/Santiago": "SCL", "America/Sao_Paulo": "GIG GRU", "America/Argentina/Buenos_Aires": "AEP EZE",
  "Europe/London": "EDI GLA LCY LGW LHR LTN MAN STN", "Europe/Dublin": "DUB", "Europe/Lisbon": "LIS OPO", "Atlantic/Reykjavik": "KEF",
  "Europe/Paris": "CDG LYS MRS NCE ORY", "Europe/Amsterdam": "AMS", "Europe/Brussels": "BRU", "Europe/Berlin": "BER DUS FRA HAM MUC STR",
  "Europe/Zurich": "GVA ZRH", "Europe/Vienna": "VIE", "Europe/Prague": "PRG", "Europe/Budapest": "BUD", "Europe/Warsaw": "KRK WAW",
  "Europe/Rome": "BLQ FCO FLR LIN MXP NAP VCE", "Europe/Madrid": "AGP BCN MAD PMI SVQ VLC", "Europe/Copenhagen": "CPH", "Europe/Oslo": "BGO OSL",
  "Europe/Stockholm": "ARN GOT", "Europe/Helsinki": "HEL", "Europe/Athens": "ATH HER JTR", "Europe/Istanbul": "IST SAW",
  "Africa/Casablanca": "CMN RAK", "Africa/Cairo": "CAI", "Africa/Nairobi": "NBO", "Africa/Addis_Ababa": "ADD", "Africa/Johannesburg": "CPT JNB",
  "Asia/Dubai": "AUH DXB", "Asia/Qatar": "DOH", "Asia/Riyadh": "JED RUH", "Asia/Jerusalem": "TLV",
  "Asia/Kolkata": "BLR BOM CCU DEL HYD MAA", "Asia/Kathmandu": "KTM", "Asia/Colombo": "CMB",
  "Asia/Bangkok": "BKK CNX DMK HKT", "Asia/Ho_Chi_Minh": "DAD HAN SGN", "Asia/Phnom_Penh": "PNH", "Asia/Singapore": "SIN", "Asia/Kuala_Lumpur": "KUL",
  "Asia/Jakarta": "CGK", "Asia/Makassar": "DPS", "Asia/Manila": "CEB MNL",
  "Asia/Hong_Kong": "HKG", "Asia/Macau": "MFM", "Asia/Taipei": "KHH TPE TSA",
  "Asia/Shanghai": "CAN CKG CSX CTU HGH KMG KWL NKG PEK PKX PVG SHA SZX TAO TFU TXN WUH XIY XMN",
  "Asia/Seoul": "CJU GMP ICN PUS", "Asia/Tokyo": "CTS FUK HIJ HND ITM KIX KOJ NGO NRT OKA SDJ UKB",
  "Australia/Sydney": "CBR SYD", "Australia/Melbourne": "MEL", "Australia/Brisbane": "BNE CNS OOL", "Australia/Perth": "PER", "Australia/Adelaide": "ADL",
  "Pacific/Auckland": "AKL CHC WLG ZQN", "Pacific/Fiji": "NAN",
};
const byCode = new Map(Object.entries(AIRPORTS).flatMap(([zone, codes]) => codes.split(" ").map((c) => [c, zone] as const)));

/** Zones of the cities in the built-in list, for trains. Countries with one zone go by country. */
const BY_COUNTRY: Record<string, string> = {
  "South Korea": "Asia/Seoul", Japan: "Asia/Tokyo", China: "Asia/Shanghai", "Hong Kong": "Asia/Hong_Kong", Macau: "Asia/Macau", Taiwan: "Asia/Taipei",
  Thailand: "Asia/Bangkok", Singapore: "Asia/Singapore", Malaysia: "Asia/Kuala_Lumpur", Vietnam: "Asia/Ho_Chi_Minh", India: "Asia/Kolkata", UAE: "Asia/Dubai",
  Turkey: "Europe/Istanbul", UK: "Europe/London", Ireland: "Europe/Dublin", France: "Europe/Paris", Netherlands: "Europe/Amsterdam", Belgium: "Europe/Brussels",
  Germany: "Europe/Berlin", Czechia: "Europe/Prague", Austria: "Europe/Vienna", Hungary: "Europe/Budapest", Switzerland: "Europe/Zurich", Italy: "Europe/Rome",
  Spain: "Europe/Madrid", Portugal: "Europe/Lisbon", Greece: "Europe/Athens", Denmark: "Europe/Copenhagen", Sweden: "Europe/Stockholm", Norway: "Europe/Oslo",
  Morocco: "Africa/Casablanca", Egypt: "Africa/Cairo",
};
const BY_CITY: Record<string, string> = {
  "New York": "America/New_York", Miami: "America/New_York", Chicago: "America/Chicago", Houston: "America/Chicago", Austin: "America/Chicago", "New Orleans": "America/Chicago",
  "San Francisco": "America/Los_Angeles", "Los Angeles": "America/Los_Angeles", Seattle: "America/Los_Angeles", Vancouver: "America/Vancouver", Montreal: "America/Toronto",
};

/** The zone of an airport code or of a station such as "Shanghai Hongqiao", when known. */
export function zoneOf(place: string, train = false): string | undefined {
  if (!train) return byCode.get(place);
  const name = place.trim().toLowerCase();
  const c = CITIES.find((x) => name === x.name.toLowerCase() || name.startsWith(`${x.name.toLowerCase()} `));
  return c && (BY_CITY[c.name] ?? BY_COUNTRY[c.country]);
}
