/**
 * The Firebase project behind accounts and sync. These two values are public by design:
 * they only say which project to talk to. What protects the data is the login plus the
 * access rules in firestore.rules.
 */
export const PROJECT_ID: string = "waypoint-e2ab7";
export const API_KEY: string = "AIzaSyBUSS--7uLrCCzzKeUwC9rVewXQWIuQUMM";

/** `VITE_EMULATOR=1 npm run dev` talks to the local Firebase emulators instead. */
export const EMULATOR = import.meta.env.DEV && import.meta.env.VITE_EMULATOR === "1";
export const configured = EMULATOR || (PROJECT_ID !== "" && API_KEY !== "");
