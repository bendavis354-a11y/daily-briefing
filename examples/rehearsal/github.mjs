/** A made-up GitHub that holds issues and what is written under them, for the tests of the shared ticks and files. Nothing here leaves the computer. */
export const OWNER = 'sample', REPO = `${OWNER}/briefing`;
export const GOOD_KEY = `github_pat_${'a'.repeat(30)}`, OTHER_KEY = `github_pat_${'b'.repeat(30)}`, NARROW_KEY = `github_pat_${'n'.repeat(30)}`;

export function madeUpGitHub() {
  const hub = {
    issues: [], comments: new Map(), full: Infinity, keys: new Set([GOOD_KEY]), known: new Set([GOOD_KEY, OTHER_KEY, NARROW_KEY]), online: true, writes: 0, calls: [],
    async fetch(url, { method = 'GET', headers = {}, body } = {}) {
      if (!hub.online) throw new TypeError('Failed to fetch');
      const u = new URL(url), [, , , , , number, lock] = u.pathname.split('/');
      const key = String(headers.Authorization || '').replace('Bearer ', '');
      hub.calls.push(`${method} ${u.pathname.split('/').slice(4).join('/')}${key ? ' with a key' : ''}`);
      const under = u.pathname.match(/\/issues\/(?:comments\/(\d+)|(\d+)\/comments)$/);
      const answer = (status, data) => new Response(status === 204 ? null : JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'x-ratelimit-remaining': '50' } });
      if (u.pathname.split('/').slice(2, 4).join('/') !== REPO) return answer(404, {});
      if (key && !hub.known.has(key)) return answer(401, { message: 'Bad credentials' });
      if (under && method === 'GET') return hub.comments.has(Number(under[1])) ? answer(200, hub.comments.get(Number(under[1]))) : answer(404, {});
      const issue = hub.issues.find(i => i.number === Number(number));
      if (method === 'GET') return number ? (issue ? answer(200, issue) : answer(404, {})) : answer(200, hub.issues.filter(i => i.state === 'open' && i.user.login === u.searchParams.get('creator')));
      if (!hub.keys.has(key)) return answer(key ? 403 : 401, { message: 'Resource not accessible by personal access token' });
      if (under && method === 'DELETE') return hub.comments.delete(Number(under[1])) ? answer(204) : answer(404, {});
      if (under) {
        const { body: words } = JSON.parse(body), id = 9000 + (hub.last = (hub.last || 0) + 1);
        if (words.length > 65536 || hub.comments.size >= hub.full) return answer(422, { message: 'no' });
        hub.comments.set(id, { id, body: words, user: { login: OWNER } });
        return answer(201, hub.comments.get(id));
      }
      if (lock) { issue.locked = true; return answer(204); }
      hub.writes++;
      const sent = JSON.parse(body);
      if (sent.body.length > 65536) return answer(422, { message: 'body is too long' });
      if (method === 'PATCH') { Object.assign(issue, sent); return answer(200, issue); }
      const made = { number: hub.issues.length + 1, state: 'open', user: { login: OWNER }, ...sent };
      hub.issues.push(made);
      return answer(201, made);
    }
  };
  return hub;
}
