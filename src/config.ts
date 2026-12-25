/**
 * The Firebase project behind accounts and sync. These values are public by design:
 * they only say which project to talk to. What protects the data is the login plus the
 * access rules in firestore.rules.
 */
export const PROJECT_ID: string = "waypoint-e2ab7";
export const API_KEY: string = "AIzaSyBUSS--7uLrCCzzKeUwC9rVewXQWIuQUMM";
/** Google login. The site's exact address must be an authorized redirect URI of this client. */
export const GOOGLE_CLIENT_ID: string = "87004014758-8vc7u00ac9fks8k2be79tf2pr0brjsoe.apps.googleusercontent.com";

/** `VITE_EMULATOR=1 npm run dev` talks to the local Firebase emulators instead. */
export const EMULATOR = import.meta.env.DEV && import.meta.env.VITE_EMULATOR === "1";
export const configured = EMULATOR || (PROJECT_ID !== "" && API_KEY !== "");

/** The helper (worker/): turns a sentence into suggested trip changes, and keeps the calendar links people turn on. */
export const AI_URL: string = EMULATOR ? "http://localhost:8799" : "https://waypoint-ai.renkecui-5b4.workers.dev";
