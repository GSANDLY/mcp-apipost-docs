import { documentUrl, hasApipostCredentials, loginUrl, readAuthState } from '../src/auth.js';

function assert(condition, message) {
  if (!condition) throw new Error(`FAIL: ${message}`);
  console.log(`PASS: ${message}`);
}

const url = 'https://docs.apipost.net/docs/detail/0123456789abcdef?target_id=fedcba9876543210';
assert(documentUrl(url) === url, 'valid detail url accepted');

for (const [input, expect] of [
  ['https://example.com/docs/detail/xxx', '仅允许'],
  ['https://docs.apipost.net/', 'detail'],
]) {
  try {
    documentUrl(input);
    assert(false, `expected throw for ${input}`);
  } catch (e) {
    console.log(`  thrown for ${input}: ${e.message}`);
    assert(e.message.includes(expect), `throw for ${input} includes "${expect}"`);
  }
}

assert(hasApipostCredentials({
  cookies: [{ domain: '.apipost.net', name: 's', value: 'x', expires: Date.now() / 1000 + 3600 }],
  origins: []
}), 'valid credentials detected');

assert(!hasApipostCredentials({
  cookies: [{ domain: '.apipost.net', name: 's', value: 'x', expires: Date.now() / 1000 - 1 }],
  origins: []
}), 'expired credentials rejected');

assert(loginUrl('https://docs.apipost.net/login') === 'https://docs.apipost.net/login', 'login url accepted');

const state = await readAuthState('/nonexistent/path.json');
assert(state === null, 'missing state returns null');

console.log('all auth smoke tests passed');
