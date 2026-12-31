// Authorization code with PKCE for an app of the owner's own. The browser ends on a local address
// that does not load; it is pasted back into the web page. Only the refresh token is kept.
import { createHash, randomBytes } from 'node:crypto';

export function createOauth({ name, clientId, secret, authorizeAt, tokenAt, redirectUri, scope, extra, connectText }, { store, fetchFn = fetch, pending = {} }) {
  const key = name.toLowerCase();
  let access = null;

  const saved = () => {
    const value = store.get(key, null);
    return value?.client === clientId ? value : null;
  };

  async function token(params) {
    const res = await fetchFn(tokenAt, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(15000),
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: clientId, ...(secret && { client_secret: secret }), ...params }).toString(),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(`${name}: ${data.error ?? res.status}`), { code: data.error });
    access = { value: data.access_token, until: Date.now() + (data.expires_in - 60) * 1000 };
    // The refresh token may be replaced; the old one then stops working.
    if (data.refresh_token) store.set(key, { client: clientId, refresh: data.refresh_token });
  }

  return {
    configured: Boolean(clientId),
    connected: () => Boolean(clientId && saved()),
    async accessToken() {
      if (access && Date.now() < access.until && saved()) return access.value;
      if (!saved()) throw new Error(connectText);
      try {
        await token({ grant_type: 'refresh_token', refresh_token: saved().refresh });
      } catch (err) {
        if (err.code !== 'invalid_grant') throw err;
        store.set(key, null); // expired or revoked
        throw new Error(connectText);
      }
      return access.value;
    },
    /** The page where the owner allows access. */
    authorizeUrl() {
      pending.verifier = randomBytes(48).toString('base64url');
      pending.state = randomBytes(16).toString('hex');
      return `${authorizeAt}?${new URLSearchParams({
        client_id: clientId, response_type: 'code', redirect_uri: redirectUri, scope, state: pending.state, ...extra,
        code_challenge_method: 'S256', code_challenge: createHash('sha256').update(pending.verifier).digest('base64url'),
      })}`;
    },
    /** The owner pastes the address the browser ended on. */
    async finish(address) {
      let params;
      try { params = new URL(String(address).trim()).searchParams; } catch { throw new Error('Paste the whole address'); }
      if (!pending.verifier || params.get('state') !== pending.state) throw new Error('That address is from another attempt. Start again.');
      if (!params.get('code')) throw new Error(`${name} did not allow it: ${String(params.get('error')).slice(0, 60)}`);
      await token({ grant_type: 'authorization_code', code: params.get('code'), redirect_uri: redirectUri, code_verifier: pending.verifier });
      delete pending.verifier;
    },
  };
}
