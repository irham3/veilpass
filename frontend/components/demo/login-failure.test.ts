import { describe, expect, it } from "vitest";

import { loginFailureMessage } from "./login-failure";

describe("loginFailureMessage", () => {
  it("tells an expired credential to renew with the same wallet", () => {
    expect(loginFailureMessage("CHALLENGE_EXPIRED")).toContain("Try again");
    expect(loginFailureMessage("CHALLENGE_EXPIRED")).toContain("do not need to enroll again");
    expect(loginFailureMessage("CREDENTIAL_EXPIRED")).toContain("same wallet");
  });
});
