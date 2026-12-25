import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const { notFound } = vi.hoisted(() => ({ notFound: vi.fn(() => { throw new Error("NEXT_NOT_FOUND"); }) }));
vi.mock("@/components/demo/host-demo", () => ({ HostDemo: ({ app }: { app: string }) => <div>{app}</div> }));
vi.mock("next/navigation", () => ({ notFound }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ host: "app-b.localhost:3000" }) }));

import HostPage, { generateMetadata } from "./page";

describe("private host routes", () => {
  it("renders the matching controlled app fixture", async () => {
    expect(renderToStaticMarkup(await HostPage({ params: Promise.resolve({ host: "app-b" }) }))).toContain("app-b");
    expect(await generateMetadata({ params: Promise.resolve({ host: "app-b" }) })).toMatchObject({ title: { absolute: "App B (Testnet), VeilPass demo site" }, robots: { index: false } });
    expect(await generateMetadata({ params: Promise.resolve({ host: "app-a" }) })).toMatchObject({ title: { absolute: "App A (Testnet), VeilPass demo site" } });
  });

  it("does not accept an unrecognized host identifier", async () => {
    await expect(HostPage({ params: Promise.resolve({ host: "app-c" }) })).rejects.toThrow("NEXT_NOT_FOUND");
  });
});
