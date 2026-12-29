/** The helper for one account, ready to paste: script.js with whose it is, and without the parts that were not chosen. */
import fs from 'node:fs';
import { branchOf } from '../mailboxes.mjs';

const WHAT = { mail: 'the mail of the last two weeks, received and sent', calendar: 'the main calendar of this account, for the next month', drive: 'the names of the files that were changed in the last week' };

export function helperText({ email, reads = ['mail'] }, repository) {
  if (!/^[\w.-]+\/[\w.-]+$/.test(repository || '')) throw new Error('This has to run in their own repository on GitHub.');
  // Google asks for permission by what stands in the text, so what is not wanted must not be in it.
  return fs.readFileSync(new URL('script.js', import.meta.url), 'utf8')
    .replace(/^\/\/#(\w+)\n([\s\S]*?)^\/\/#end\n/gm, (all, what, part) => (reads.includes(what) ? part.replace(/^\n/, '') : ''))
    .replace(/^ {4}\/\/#(\w+)\n([\s\S]*?)^ {4}\/\/#end\n/gm, (all, what, part) => (reads.includes(what) ? part : ''))
    .replaceAll('__EMAIL__', email.toLowerCase()).replaceAll('__REPOSITORY__', repository).replaceAll('__BRANCH__', branchOf(email))
    .replace('__WHAT__', reads.map(r => WHAT[r]).filter(Boolean).join(';\n *      '));
}
