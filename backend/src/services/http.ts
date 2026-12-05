export type Fetch = typeof fetch;

/** A public data service failed. The message never contains the requested URL. */
export class UpstreamError extends Error {
  readonly status = 502;
}

export async function getJson(fetcher: Fetch, url: URL, timeoutMs = 5_000): Promise<unknown> {
  try {
    const response = await fetcher(url, {
      signal: AbortSignal.timeout(timeoutMs),
      redirect: "error",
      headers: { Accept: "application/json" },
    });
    if (!response.ok) throw new UpstreamError(`${url.hostname}: HTTP ${response.status}`);
    return await response.json();
  } catch (error) {
    if (error instanceof UpstreamError) throw error;
    // The original error is dropped on purpose: the URL can hold a position.
    throw new UpstreamError(`${url.hostname}: unreachable or invalid answer`);
  }
}

/** Reads a JSON body, giving up beyond `maxBytes`. */
export async function readJson(response: Response, maxBytes: number): Promise<unknown> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of response.body ?? []) {
    size += chunk.byteLength;
    if (size > maxBytes) throw new UpstreamError("answer too large");
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}
