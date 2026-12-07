import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { documentUrl, hasApipostCredentials, loginUrl } from '../src/auth.js';

describe('auth', () => {
  it('accepts valid apipost detail urls', () => {
    const url = 'https://docs.apipost.net/docs/detail/0123456789abcdef?target_id=fedcba9876543210';
    assert.equal(documentUrl(url), url);
  });

  it('rejects non-apipost urls', () => {
    assert.throws(() => documentUrl('https://example.com/docs/detail/xxx'), /apipost/i);
  });

  it('rejects non-detail apipost urls', () => {
    assert.throws(() => documentUrl('https://docs.apipost.net/'), /detail/);
  });

  it('detects apipost credentials', () => {
    const state = {
      cookies: [
        { domain: '.apipost.net', name: 'session', value: 'x', expires: Date.now() / 1000 + 3600 },
      ],
      origins: [],
    };
    assert.equal(hasApipostCredentials(state), true);
  });

  it('rejects expired credentials', () => {
    const state = {
      cookies: [
        { domain: '.apipost.net', name: 'session', value: 'x', expires: Date.now() / 1000 - 1 },
      ],
      origins: [],
    };
    assert.equal(hasApipostCredentials(state), false);
  });

  it('accepts apipost login url', () => {
    assert.equal(loginUrl('https://docs.apipost.net/login'), 'https://docs.apipost.net/login');
  });
});
