import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

async function revealWholePage(page: Page) {
  const viewportHeight = page.viewportSize()?.height ?? 720;
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  for (let y = 0; y < height; y += Math.max(320, viewportHeight - 120)) {
    await page.evaluate((position) => window.scrollTo(0, position), y);
    await page.waitForTimeout(60);
  }
  await page.evaluate(() => window.scrollTo(0, 0));
}

test("landing explains and demonstrates the narrow privacy boundary", async ({ page }, testInfo) => {
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Prove access");
  const payload = page.getByTestId("hero-payload");
  await expect(payload).toContainText("walletAddress");
  await page.getByRole("button", { name: "VeilPass login" }).click();
  await expect(payload).not.toContainText("walletAddress");
  await expect(payload).toContainText("privateAppId");
  await expect(page.getByText(/does not provide network anonymity/i)).toBeVisible();
  if (testInfo.project.name === "chromium") {
    await revealWholePage(page);
    await page.screenshot({ path: "docs/evidence/landing-desktop.png", fullPage: true });
  }
});

test("the demo is one path from the landing page to both live apps", async ({ page }) => {
  await page.goto("/");
  await page.locator("#main-content, main").first().getByRole("link", { name: "Try the demo" }).first().click();
  await expect(page).toHaveURL(/\/demo$/);
  await expect(page.getByRole("link", { name: "Enroll with Freighter" })).toHaveAttribute("href", /\/dashboard\/enroll$/);
  await expect(page.getByRole("link", { name: "Open App A" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Open App B" })).toBeVisible();
});

test("App B compares the ID a signed-in visitor carries over from App A, then signs out", async ({ page }) => {
  let signedIn = true;
  await page.route("**/api/session", (route) => {
    if (route.request().method() === "DELETE") { signedIn = false; return route.fulfill({ status: 204 }); }
    return route.fulfill({ status: signedIn ? 200 : 401, contentType: "application/json", body: JSON.stringify(signedIn ? { authenticated: true, privateAppId: "vp_app_b_id" } : { authenticated: false }) });
  });
  await page.goto("http://app-b.localhost:3000/#other-id=vp_app_a_id");
  await expect(page.getByTestId("private-id")).toHaveText("vp_app_b_id");
  await expect(page.getByTestId("other-id")).toHaveText("vp_app_a_id");
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations.filter((violation) => ["serious", "critical"].includes(violation.impact ?? ""))).toEqual([]);
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("button", { name: "Login with VeilPass" })).toBeEnabled();
  await expect(page.getByRole("heading", { name: "Private feedback" })).toBeFocused();
});

test("landing FAQ opens privacy and deployment answers", async ({ page }) => {
  await page.goto("/");

  await expect(page.getByRole("heading", { name: "Questions reviewers ask first" })).toBeVisible();
  await page.getByRole("button", { name: "Does VeilPass make the user anonymous?" }).click();
  await expect(page.getByText(/No\. The issuer sees the wallet during enrollment\./)).toBeVisible();
  await page.getByRole("button", { name: "Can I deploy this from the frontend folder?" }).click();
  await expect(page.getByText(/Set Vercel's Root Directory to frontend/)).toBeVisible();
});

test("VeilPass owns every browser and install surface", async ({ page, request }) => {
  await page.goto("/");

  const iconHrefs = await page.locator('link[rel="icon"]').evaluateAll((links) =>
    links.map((link) => (link as HTMLLinkElement).href),
  );
  expect(iconHrefs.some((href) => href.includes("/icon.svg"))).toBe(true);
  expect(iconHrefs.every((href) => !href.includes("/favicon.ico"))).toBe(true);
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveCount(1);

  const manifest = await request.get("/manifest.webmanifest");
  expect(manifest.status()).toBe(200);
  await expect(manifest.json()).resolves.toMatchObject({
    name: "VeilPass",
    short_name: "VeilPass",
    theme_color: "#0B0F0E",
  });

  for (const templateAsset of ["next.svg", "vercel.svg", "file.svg", "globe.svg", "window.svg"]) {
    expect((await request.get(`/${templateAsset}`)).status()).toBe(404);
  }
});

test("five-step two-origin reviewer script", async ({ page }, testInfo) => {
  await page.goto("/demo");
  if (testInfo.project.name === "chromium") await page.screenshot({ path: "docs/evidence/demo-desktop.png", fullPage: true });
  const payload = page.getByTestId("demo-payload");
  await page.getByRole("button", { name: "Login with VeilPass" }).click();
  await expect(payload).toContainText("vp_appA_72f1");
  const appA = await payload.textContent();
  await page.getByRole("button", { name: "Login with VeilPass" }).click();
  expect(await payload.textContent()).toBe(appA);
  await page.getByRole("tab", { name: /App B/ }).click();
  await page.getByRole("button", { name: "Login with VeilPass" }).click();
  await expect(payload).toContainText("vp_appB_19c8");
  expect(await payload.textContent()).not.toBe(appA);
  await page.getByRole("button", { name: "Replay last challenge" }).click();
  await expect(payload).toContainText("CHALLENGE_SPENT");
  await page.getByRole("button", { name: "Revoke credential" }).click();
  await page.getByRole("button", { name: "Login with VeilPass" }).click();
  await expect(payload).toContainText("CREDENTIAL_REVOKED");
});

test("host surfaces exclude a known wallet from private login state", async ({ page, context }) => {
  const knownWallet = "GAKNOWNTESTWALLETADDRESSFORPRIVACYASSERTION";
  const consoleEntries: string[] = [];
  const responseBodies: string[] = [];
  page.on("console", (message) => consoleEntries.push(message.text()));
  page.on("response", async (response) => { if (response.url().includes("/api/")) responseBodies.push(await response.text().catch(() => "")); });
  await page.goto("/demo");
  await page.getByRole("button", { name: "Login with VeilPass" }).click();
  await page.getByRole("tab", { name: /App B/ }).click();
  await page.getByRole("button", { name: "Login with VeilPass" }).click();
  const rendered = await page.locator("body").innerText();
  const local = await page.evaluate(() => JSON.stringify(localStorage));
  const session = await page.evaluate(() => JSON.stringify(sessionStorage));
  const cookies = await context.cookies();
  expect([rendered, local, session, JSON.stringify(cookies), consoleEntries.join("\n"), responseBodies.join("\n")].join("\n")).not.toContain(knownWallet);
});

test("App A and App B resolve as distinct local host origins", async ({ page }) => {
  await page.goto("http://app-a.localhost:3000");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Holder dashboard");
  await expect(page.getByRole("link", { name: "VeilPass home" })).toHaveCount(0);

  await page.goto("http://app-b.localhost:3000");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Private feedback");
});

test("landing examples and footer links match the documented API", async ({ page }) => {
  await page.goto("/");
  const example = page.getByTestId("success-response");
  await expect(example).toContainText('"eligible": true');
  await expect(example).toContainText('"expiresAt": "');

  const footer = page.locator("footer");
  for (const [label, path, heading] of [
    ["Security", "/docs/threat-model", "Threat model"],
    ["Privacy model", "/docs/privacy", "Privacy model"],
    ["Identity limits", "/docs/identity", "Identity semantics"],
  ]) {
    const link = footer.getByRole("link", { name: label });
    await expect(link).toHaveAttribute("href", path);
    await link.click();
    await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
    await page.goto("/");
  }
});

test("landing reveals remain readable after scrolling and with reduced motion", async ({ page, browser }) => {
  await page.goto("/");
  const payload = page.getByTestId("hero-payload");
  await payload.scrollIntoViewIfNeeded();
  await expect(payload.locator("xpath=ancestor::*[contains(@class,'reveal-motion')][1]")).toHaveCSS("opacity", "1");

  const context = await browser.newContext({ reducedMotion: "reduce" });
  const reducedPage = await context.newPage();
  await reducedPage.goto("/");
  await expect(reducedPage.locator(".reveal-motion").first()).toHaveCSS("opacity", "1");
  await context.close();
});

test("hosted login retains its opener and enables a stored local credential", async ({ page }) => {
  await page.goto("http://app-a.localhost:3000");
  const challengeResponse = page.waitForResponse((response) => response.url().endsWith("/api/challenges") && response.status() === 201);
  const [popup] = await Promise.all([
    page.waitForEvent("popup"),
    page.getByRole("button", { name: "Login with VeilPass" }).click(),
  ]);
  await popup.waitForLoadState("domcontentloaded");
  await expect.poll(() => popup.evaluate(() => Boolean(window.opener))).toBe(true);
  await challengeResponse;

  const field = "a".repeat(64);
  const timestamp = new Date().toISOString();
  await popup.evaluate(async ({ field, timestamp }) => {
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("veilpass-credential-v1", 1);
      request.onupgradeneeded = () => request.result.createObjectStore("credentials");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction("credentials", "readwrite");
      transaction.objectStore("credentials").put({
        gateId: "premium-holder",
        epoch: 1,
        commitment: field,
        credentialSalt: field,
        credentialRoot: field,
        leafNonce: field,
        merklePath: Array.from({ length: 16 }, () => field),
        pathIsRight: Array.from({ length: 16 }, () => false),
        revocationHash: field,
        expiresAt: "2030-01-01T00:00:00.000Z",
        issuerPublicKey: "test-key",
        issuerSignature: "test-signature",
        subjectSecret: "test-secret",
        storedAt: timestamp,
      }, "premium-holder");
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
    });
    database.close();
  }, { field, timestamp });

  const reloadResponse = await popup.reload();
  expect(reloadResponse?.headers()["cross-origin-opener-policy"]).toBe("unsafe-none");
  await expect(popup.getByRole("button", { name: "Continue" })).toBeEnabled();
  await popup.close();
});

for (const route of ["/", "/demo", "/dashboard", "/dashboard/enroll", "/docs"]) {
  test(`@a11y ${route} has no serious accessibility violations`, async ({ page }) => {
    await page.goto(route);
    const results = await new AxeBuilder({ page }).analyze();
    expect(results.violations.filter((violation) => ["serious", "critical"].includes(violation.impact ?? ""))).toEqual([]);
  });
}

test("reduced motion disables long transitions", async ({ browser }) => {
  const context = await browser.newContext({ reducedMotion: "reduce" });
  const page = await context.newPage();
  await page.goto("/");
  const reduced = await page.evaluate(() => ({ media: matchMedia("(prefers-reduced-motion: reduce)").matches, duration: getComputedStyle(document.body).animationDuration }));
  expect(reduced.media).toBe(true);
  expect(Number.parseFloat(reduced.duration)).toBeLessThanOrEqual(0.01);
  await context.close();
});

test("@security security headers and trusted-origin API boundary are enforced", async ({ page, request }) => {
  const response = await page.goto("/");
  const headers = response?.headers() ?? {};
  expect(headers["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(headers["referrer-policy"]).toBe("no-referrer");
  expect(headers["x-content-type-options"]).toBe("nosniff");
  const rejected = await request.post("/api/challenges", { headers: { Origin: "https://evil.example" }, data: { gateId: "premium-holder" } });
  expect(rejected.status()).toBe(403);
  await expect(rejected.json()).resolves.toMatchObject({ ok: false, error: "ORIGIN_MISMATCH" });
});

test("pinned Barretenberg WASM can load its embedded data artifact under CSP", async ({ page }) => {
  await page.goto("/dashboard/enroll");
  const result = await page.evaluate(async () => {
    try {
      const response = await fetch("data:text/plain;base64,dmVpbHBhc3M=");
      return await response.text();
    } catch (error) {
      return error instanceof Error ? error.message : String(error);
    }
  });
  expect(result).toBe("veilpass");
});

test("browser enrollment creates a real local commitment with a simulated wallet and issuer", async ({ page }) => {
  const field = "0".repeat(64);
  const wallet = `G${"A".repeat(55)}`;
  await page.addInitScript(({ wallet }) => {
    Object.defineProperty(window, "freighter", { configurable: true, value: true });
    window.addEventListener("message", (event) => {
      const request = event.data as { source?: string; messageId?: number; type?: string };
      if (request.source !== "FREIGHTER_EXTERNAL_MSG_REQUEST") return;
      const response = request.type === "REQUEST_ACCESS"
        ? { publicKey: wallet }
        : request.type === "REQUEST_NETWORK_DETAILS"
          ? { networkDetails: { network: "TESTNET", networkPassphrase: "Test SDF Network ; September 2015" } }
          : request.type === "REQUEST_ALLOWED_STATUS"
            ? { isAllowed: true }
            : request.type === "SUBMIT_BLOB"
              ? { signedBlob: "dGVzdC1zaWduYXR1cmU=", signerAddress: wallet }
              : {};
      window.postMessage({ source: "FREIGHTER_EXTERNAL_MSG_RESPONSE", messagedId: request.messageId, ...response }, window.location.origin);
    });
  }, { wallet });
  await page.route("**/api/enrollment/eligibility", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ eligible: true }) }));
  await page.route("**/api/enrollment/challenge", (route) => route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify({ challengeId: "11111111-1111-4111-8111-111111111111", gateId: "premium-holder", message: "VeilPass local browser test" }) }));
  await page.route("**/api/enrollment/issue", async (route) => {
    const request = route.request().postDataJSON() as { commitment: string; credentialSalt: string };
    await route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify({
      gateId: "premium-holder", epoch: 1, commitment: request.commitment, credentialSalt: request.credentialSalt,
      credentialRoot: field, leafIndex: 0, leafNonce: field, merklePath: Array.from({ length: 16 }, () => field),
      pathIsRight: Array.from({ length: 16 }, () => false), revocationHash: field,
      expiresAt: "2030-01-01T00:00:00.000Z", issuerPublicKey: "test-issuer", issuerSignature: "test-signature",
    }) });
  });

  await page.goto("/dashboard/enroll");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Connect Freighter and enroll" }).click();
  await expect(page.getByRole("heading", { name: "You are enrolled" })).toBeVisible({ timeout: 60_000 });
});

test("landing and enrollment explain every Freighter step before the first click", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Enrollment takes two Freighter prompts" })).toBeVisible();
  await expect(page.getByText("Approve the enrollment message without switching accounts.")).toBeVisible();
  await expect(page.getByText(/not a transaction, and it cannot move your funds/i)).toBeVisible();

  await page.goto("/dashboard/enroll");
  await expect(page.getByRole("button", { name: "Connect Freighter and enroll" })).toBeDisabled();
  await expect(page.getByText("Second prompt: not a transaction, moves no funds")).toBeVisible();
  await page.getByRole("checkbox").click();
  await expect(page.getByRole("button", { name: "Connect Freighter and enroll" })).toBeEnabled();
});

test("docs navigation stays oriented without replaying route-entry animation", async ({ page }, testInfo) => {
  await page.goto("/docs");
  await expect(page.locator(".route-transition")).toHaveCount(0);
  if (testInfo.project.name === "mobile") {
    const article = page.getByRole("heading", { level: 1, name: "Developer documentation" });
    const box = await article.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.y).toBeLessThan(page.viewportSize()!.height);
  }
  await page.screenshot({ path: `docs/evidence/docs-${testInfo.project.name}.png`, fullPage: true });
  if (testInfo.project.name === "mobile") await page.locator("details summary").click();
  const docsNav = testInfo.project.name === "mobile"
    ? page.locator("details[open]").getByRole("navigation", { name: "Documentation" })
    : page.locator("aside").getByRole("navigation", { name: "Documentation" }).last();
  await expect(docsNav).toBeVisible();
  await docsNav.getByRole("link", { name: "Enrollment" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Enrollment" })).toBeVisible();
  if (testInfo.project.name === "mobile") {
    await expect(page.locator("details summary")).toContainText("Enrollment");
    await page.locator("details summary").click();
  }
  await expect(docsNav.getByRole("link", { name: "Enrollment" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("heading", { name: "Before clicking" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "If no Freighter window appears" })).toBeVisible();
});

test("@security public APIs reject oversized and structurally hostile input without leaking internals", async ({ request }) => {
  const oversized = await request.post("/api/challenges", {
    headers: {
      Origin: "http://localhost:3000",
      "Content-Type": "application/json",
    },
    data: { gateId: "premium-holder", padding: "x".repeat(4500) },
  });
  expect(oversized.status()).toBe(400);
  const oversizedBody = await oversized.text();
  expect(oversizedBody).not.toMatch(/stack|postgres|database|secret|node_modules/i);

  const polluted = await request.post("/api/challenges", {
    headers: { Origin: "http://localhost:3000" },
    data: { gateId: "premium-holder", __proto__: { admin: true }, admin: true },
  });
  expect(polluted.status()).toBe(400);
  await expect(polluted.json()).resolves.toMatchObject({ ok: false, error: "GATE_MISMATCH" });
});

test("@security session and error responses are non-cacheable and omit sensitive fields", async ({ request }) => {
  const session = await request.get("/api/session");
  expect(session.status()).toBe(401);
  expect(session.headers()["cache-control"]).toContain("no-store");
  const payload = await session.json();
  expect(payload).toEqual({ authenticated: false });
  expect(JSON.stringify(payload)).not.toMatch(/wallet|token|cookie|stack|secret/i);
});

test("@system landing content survives scrolling, keyboard focus, and viewport constraints", async ({ page }) => {
  await page.goto("/");
  await revealWholePage(page);

  await expect(page.getByRole("heading", { name: "Read the response, then check the claims" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Questions reviewers ask first" })).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);

  await page.keyboard.press("Tab");
  await expect(page.locator(":focus-visible")).toHaveCount(1);
});

test("primary surfaces complete an initial render within the server sanity budget", async ({ page }) => {
  await page.goto("/demo");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Log in to two apps");
  await page.goto("/demo");
  const duration = await page.evaluate(() => performance.getEntriesByType("navigation").map((entry) => entry.duration)[0] ?? Number.POSITIVE_INFINITY);
  // This is a broad responsiveness guard, not a detailed performance benchmark.
  expect(duration).toBeLessThan(8_000);
});
