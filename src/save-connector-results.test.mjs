/** Run: node src/save-connector-results.test.mjs */
import assert from 'node:assert';
import { classify, resultsIn } from './save-connector-results.mjs';

const thread = JSON.stringify({ id: 't1', messages: [{ id: 'm1', threadId: 't1' }] });
const line = (id, text) => JSON.stringify({ timestamp: '2027-01-20T10:00:00Z', message: { content: [{ type: 'tool_result', tool_use_id: id, content: [{ type: 'text', text }] }] } });
const moved = 'Error: result exceeds maximum. Output has been saved to /home/x/.claude/projects/p/s/tool-results/mcp-Gmail-abc.txt.\nFormat: JSON';

assert.deepStrictEqual(classify(thread), { dir: 'mail', name: 'thread-t1', size: 1 });
assert.strictEqual(classify(JSON.stringify({ threads: [{ id: 'a', messages: [] }] }), 'toolu_12').name, 'search-toolu_12');
assert.strictEqual(classify(JSON.stringify({ summary: 'me@x.example', events: [] })).dir, 'calendar');
for (const other of ['plain words', '{"a":1}', '{broken', JSON.stringify({ id: 'x', messages: [{ role: 'user' }] })]) assert.strictEqual(classify(other), null, other);
const found = resultsIn([line('a', thread), line('b', moved), '{"tool_result": broken', line('c', 'ls output')].join('\n'), f => (f.endsWith('/mcp-Gmail-abc.txt') ? thread : ''));
assert.deepStrictEqual(found.map(r => Boolean(classify(r.text))), [true, true, false], 'a long result is read from where it was moved');
console.log('All connector result checks passed.');
