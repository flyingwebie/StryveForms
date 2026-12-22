import { loadAppLocale } from "./lib/i18n";

// The app is imported only after its language is ready: many texts are
// constants, read once when their file loads.
await loadAppLocale();
await import("./hydrate");
