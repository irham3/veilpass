import { describe, expect, it } from "vitest";

import { loginFailureMessage } from "./login-failure";

describe("loginFailureMessage", () => {
  it("keeps re-enrollment advice for an expired credential only", () => {
    expect(loginFailureMessage("CHALLENGE_EXPIRED")).toContain("Try again");
    expect(loginFailureMessage("CHALLENGE_EXPIRED")).toContain("do not need to enroll again");
    expect(loginFailureMessage("CREDENTIAL_EXPIRED")).toContain("Enroll again");
  });
});
