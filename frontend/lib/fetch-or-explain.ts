/** `fetch` that turns the browser's bare "Failed to fetch" into something a visitor can act on. */
export async function fetchOrExplain(path: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(path, init);
  } catch (cause) {
    throw new Error("VeilPass could not be reached. Check your internet connection, then try again.", { cause });
  }
}
