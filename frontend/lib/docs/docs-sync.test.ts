import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";

import { describe, expect, it } from "vitest";

import { docs } from "./content";

const frontendRoot = process.cwd();
const repositoryRoot = join(frontendRoot, "..");

function read(relativePath: string, root = frontendRoot) {
  return readFileSync(join(root, relativePath), "utf8");
}

function routeFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    return entry.isDirectory() ? routeFiles(path) : entry.name === "route.ts" ? [path] : [];
  });
}

function endpointFromRoute(path: string): string[] {
  const source = readFileSync(path, "utf8");
  const route = relative(join(frontendRoot, "app", "api"), path)
    .split(sep)
    .slice(0, -1)
    .join("/");
  return [...source.matchAll(/export\s+async\s+function\s+(GET|POST|PUT|PATCH|DELETE)\s*\(/g)]
    .map((match) => `${match[1]} /api/${route}`);
}

describe("published and hosted docs stay aligned with the implementation", () => {
  const hostedDocs = ["guides", "content", "samples"].map((name) => read(`lib/docs/${name}.ts`)).join("\n");
  const githubReadme = read("README.md", repositoryRoot);
  const landingPrivacy = read("components/landing/build.tsx");
  const structuredFaq = read("lib/seo.ts");
  const llmsText = read("public/llms.txt");
  const pricing = read("public/pricing.md");
  const changelog = read("CHANGELOG.md", repositoryRoot);

  it("document every implemented API method and path on both public references", () => {
    const endpoints = routeFiles(join(frontendRoot, "app", "api")).flatMap(endpointFromRoute);
    const normalizedGithubReadme = githubReadme.replace(/[|`]/g, " ").replace(/\s+/g, " ");
    expect(endpoints.length).toBeGreaterThan(0);
    for (const endpoint of endpoints) {
      expect(hostedDocs, `Website docs are missing ${endpoint}`).toContain(endpoint);
      expect(normalizedGithubReadme, `GitHub README is missing ${endpoint}`).toContain(endpoint);
    }
  });

  it("keeps the privacy claim and sensitive proof handling explicit", () => {
    for (const docs of [hostedDocs, githubReadme, llmsText, pricing]) {
      expect(docs).toMatch(/not an anonymity system|not.*anonymity/i);
      expect(docs).toContain("wallet address");
      expect(docs).toContain("proof");
      expect(docs).toMatch(/not log|never log|do not log|no.*log/i);
    }
    expect(landingPrivacy).toContain("proof and public inputs");
    expect(landingPrivacy).toContain("never log");
    expect(structuredFaq).toContain("host's POST /api/verify endpoint");
    expect(llmsText).not.toContain("host does not receive the wallet address, raw proof");
    expect(hostedDocs).toMatch(/linear hash \(Pedersen\).*Poseidon2.*IP address, timing/);
    expect(hostedDocs).toContain("loginNullifier");
    expect(hostedDocs).toContain("POST /api/challenges");
    expect(hostedDocs).toContain("POST /api/verify");
  });

  it("ships complete package-root READMEs and documents the declared public API", () => {
    const packageDirectories = ["shared", "sdk", "server", "contract-bindings"];
    for (const directory of packageDirectories) {
      const packageDirectory = join(frontendRoot, "packages", directory);
      const metadata = JSON.parse(readFileSync(join(packageDirectory, "package.json"), "utf8")) as {
        name: string;
        version: string;
        homepage?: string;
        files?: string[];
        exports?: Record<string, unknown>;
      };
      const packageReadme = readFileSync(join(packageDirectory, "README.md"), "utf8");
      expect(packageReadme, `${metadata.name} README needs a package-specific title`).toContain(`# \`${metadata.name}\``);
      if (directory === "contract-bindings") {
        expect(packageReadme, `${metadata.name} README must state its workspace version`).toContain(metadata.version);
      } else {
        expect(packageReadme, `${metadata.name} README must link to the published version history`).toContain("npm version history");
      }
      expect(metadata.files, `${metadata.name} tarball must include its README`).toContain("README.md");
      expect(packageReadme, `${metadata.name} docs must disclose its operational/security scope`).toMatch(/security|production|testnet/i);
      expect(metadata.homepage, `${metadata.name} npm metadata needs a public documentation link`).toMatch(/^https:\/\/veilpass\.dev\/docs\//);

      for (const exportPath of Object.keys(metadata.exports ?? {})) {
        const specifier = exportPath === "." ? metadata.name : `${metadata.name}${exportPath.slice(1)}`;
        expect(packageReadme, `${metadata.name} README is missing export ${specifier}`).toContain(specifier);
      }
    }

    expect(read("packages/sdk/README.md")).toContain("/api/challenges");
    expect(read("packages/sdk/README.md")).toContain("/api/verify");
    expect(read("packages/server/README.md")).toContain("atomically");
    expect(read("packages/shared/README.md")).toContain("verifyResultSchema");
    expect(read("packages/contract-bindings/README.md")).not.toContain("INSERT_RPC_URL_HERE");
    expect(hostedDocs).toContain("https://www.npmjs.com/package/@veilpass/sdk");
    expect(hostedDocs).toContain("Two-origin host example");
    expect(read("examples/two-origin-dapp/README.md")).toContain("@veilpass/sdk");
    expect(read("examples/two-origin-dapp/README.md")).toContain("/api/challenges");
    expect(read("examples/two-origin-dapp/README.md")).toContain("/api/verify");
    expect(read("packages/sdk/README.md")).toContain("frontend/examples/two-origin-dapp");
    expect(llmsText).toContain("https://www.npmjs.com/package/@veilpass/server");
    const currentPackageVersion = JSON.parse(readFileSync(join(frontendRoot, "packages/sdk/package.json"), "utf8")) as { version: string };
    expect(changelog).toContain(`## [${currentPackageVersion.version}]`);
  });

  it("says that no formal audit happened and shows the configured Testnet contract", () => {
    const audit = "VeilPass has not had a formal security audit.";
    const networks = JSON.stringify(docs.networks);
    for (const text of [networks, githubReadme, ...["shared", "sdk", "server"].map((name) => read(`packages/${name}/README.md`))]) expect(text).toContain(audit);
    const contractId = /^NEXT_PUBLIC_VEILPASS_CONTRACT_ID=(C\w+)$/m.exec(read(".env.example"))?.[1];
    expect(contractId).toBeDefined();
    expect(networks).toContain(`"Contract ID","${contractId}"`);
    expect(githubReadme).toContain(`| Contract ID | \`${contractId}\` |`);
  });

  it("sends integrators to the host starter and keeps the new integration facts in the docs", () => {
    const serverReadme = read("packages/server/README.md");
    for (const file of ["lib/zk.mjs", "lib/policy.mjs", "lib/store.mjs"]) {
      expect(existsSync(join(frontendRoot, "examples/host-starter", file)), `${file} is missing from the host starter`).toBe(true);
      expect(hostedDocs, `Website docs do not name ${file}`).toContain(file);
      expect(serverReadme, `Server README does not name ${file}`).toContain(file);
    }
    for (const text of [githubReadme, llmsText, read("packages/sdk/README.md"), serverReadme]) expect(text).toContain("frontend/examples/host-starter");
    for (const text of [hostedDocs, serverReadme]) {
      expect(text).toContain("veilpass:gate:");
      expect(text).toContain("veilpass:origin:");
      expect(text).toContain("veilpass_membership.vk");
    }
    expect(hostedDocs).not.toContain("verifyNoirMembershipProof");
    expect(serverReadme).not.toContain("verifyWithPinnedNoirKey");
    expect(hostedDocs).not.toContain("time after which the login is no longer valid");
    expect(serverReadme).not.toContain("to bound its lifetime");
  });
});
