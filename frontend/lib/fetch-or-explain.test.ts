import { afterEach, expect, it, vi } from "vitest";

import { fetchOrExplain } from "./fetch-or-explain";

afterEach(() => vi.unstubAllGlobals());

it("passes a reply through and explains a lost connection", async () => {
  const reply = new Response("ok");
  vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(reply).mockRejectedValueOnce(new TypeError("Failed to fetch")));
  await expect(fetchOrExplain("/api/x", { method: "POST" })).resolves.toBe(reply);
  await expect(fetchOrExplain("/api/x", { method: "POST" })).rejects.toThrow("Check your internet connection");
});
