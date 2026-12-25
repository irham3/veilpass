import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

// The app refuses to load without a network. Tests run on Testnet unless they say otherwise.
process.env.NEXT_PUBLIC_STELLAR_NETWORK ??= "TESTNET";

afterEach(cleanup);
