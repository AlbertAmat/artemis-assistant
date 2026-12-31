export async function request(url, options = {}, fetchFn = fetch) {
  const res = await fetchFn(url, { signal: AbortSignal.timeout(15000), ...options });
  if (!res.ok) throw new Error(`HTTP ${res.status} en ${new URL(url).pathname}`);
  return res;
}
