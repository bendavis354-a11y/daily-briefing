/**
 * What an opened task shows of the messages behind it.
 * Run: node src/words.test.mjs
 */
import assert from 'node:assert';
import { excerpts, tidyWords, wordsAround } from './words.mjs';

let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log(`  ok  ${name}`); };
const mail = (at, text, more = {}) => ({ kind: 'email', at, who: 'Lena', fromMe: false, aside: false, text, ...more });

check('lines stay, gaps and long web addresses go', () => {
  assert.strictEqual(tidyWords('Hi Ben,\r\n\r\n\r\n\r\n  two   things: \n- one\n'), 'Hi Ben,\n\ntwo things:\n- one');
  assert.strictEqual(tidyWords(`See <https://www.shop.example/${'a'.repeat(80)}?id=1> .`), 'See shop.example/….');
  assert.strictEqual(tidyWords('See https://a.example/b . Thanks'), 'See https://a.example/b. Thanks');
  assert.strictEqual(tidyWords(null), '');
});
check('a long message ends at a word, and says that there is more', () => {
  const [one] = excerpts([{ who: 'Lena', at: 1, text: 'word '.repeat(400) }]);
  assert.ok(one.text.length <= 901 && /word…$/.test(one.text) && one.cut);
  assert.deepStrictEqual(excerpts([{ who: 'Lena', at: 1, text: 'Short.' }]), [{ who: 'Lena', at: 1, text: 'Short.' }]);
  assert.strictEqual(excerpts([{ who: 'Lena', at: 1, text: 'Its first lines', cut: true }])[0].cut, true);
  assert.deepStrictEqual(excerpts([{ who: 'Lena', at: 1, text: ' \n ' }]), []);
});
check('the message that asks comes first, then the newest after it', () => {
  const thread = [mail(1, 'before'), mail(2, 'Can you sign?'), mail(3, 'old'), mail(4, 'mine', { fromMe: true }), mail(5, 'last'), mail(6, 'an aside', { aside: true })];
  assert.deepStrictEqual(wordsAround(thread[1], [...thread].reverse()).map(w => [w.who, w.text]), [['Lena', 'Can you sign?'], ['You', 'mine'], ['Lena', 'last']]);
  assert.deepStrictEqual(wordsAround(thread[4], thread).map(w => w.text), ['last']);
});
check('a chat starts a little earlier, and keeps what was asked', () => {
  const chat = Array.from({ length: 12 }, (_, i) => mail(i, `t${i}`, { kind: 'text' }));
  assert.deepStrictEqual(wordsAround(chat[3], chat).map(w => w.text), ['t1', 't2', 't3', 't9', 't10', 't11']);
  assert.deepStrictEqual(wordsAround(chat[0], chat).map(w => w.text), ['t0', 't7', 't8', 't9', 't10', 't11']);
});
check('an event has no words of its own', () => {
  assert.deepStrictEqual(wordsAround({ kind: 'event', at: 1 }, []), []);
  assert.deepStrictEqual(wordsAround(null, []), []);
});
console.log(`${passed} checks passed`);
