import { ConfigError, parseConfig } from "./config.mjs";

function load() {
  try {
    return parseConfig(process.env);
  } catch (error) {
    if (!(error instanceof ConfigError)) throw error;
    console.error(error.message);
    process.exit(1);
  }
}

/** The validated settings. Every other module reads configuration from here, never from process.env. */
export const config = load();
