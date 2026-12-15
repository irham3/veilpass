/** HTTP status for a failed verification, the same as the reference app and the API docs: 403, 503 or 400. */
export function verifyFailureStatus(error) {
  if (error === "SERVICE_UNAVAILABLE") return 503;
  return error === "ORIGIN_MISMATCH" ? 403 : 400;
}
