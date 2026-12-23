import "server-only";

export async function readJsonLimited(request: Request, maximumBytes = 2_000_000): Promise<unknown> {
  const declared = Number.parseInt(request.headers.get("content-length") ?? "0", 10);
  if (declared > maximumBytes) throw new Error("Request body too large");
  // Count while reading, so a request that declares no length cannot fill memory first.
  const decoder = new TextDecoder();
  let received = 0;
  let text = "";
  const reader = request.body?.getReader();
  for (let part = await reader?.read(); part && !part.done; part = await reader?.read()) {
    received += part.value.byteLength;
    if (received > maximumBytes) {
      await reader?.cancel().catch(() => undefined);
      throw new Error("Request body too large");
    }
    text += decoder.decode(part.value, { stream: true });
  }
  return JSON.parse(text + decoder.decode());
}
