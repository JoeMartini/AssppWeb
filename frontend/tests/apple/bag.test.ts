import { beforeEach, describe, expect, it, vi } from 'vitest';
import { buildPlist } from '../../src/apple/plist';
import { defaultAuthURL, fetchBag, normalizeAuthURL } from '../../src/apple/bag';

describe('apple/bag', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('parses authenticateAccount from urlBag', async () => {
    const xml = buildPlist({
      urlBag: {
        authenticateAccount: 'https://buy.itunes.apple.com/WebObjects/MZFinance.woa/wa/authenticate',
      },
    });
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        text: async () => xml,
      }),
    );

    const result = await fetchBag('aabbccddeeff');

    expect(result.authURL).toBe('https://buy.itunes.apple.com/WebObjects/MZFinance.woa/wa/authenticate');
  });

  it('normalizes a native auth endpoint at the plist root to the /fast/ path', async () => {
    const xml = buildPlist({
      authenticateAccount: 'https://auth.itunes.apple.com/auth/v1/native',
    });
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        text: async () => xml,
      }),
    );

    const result = await fetchBag('aabbccddeeff');

    expect(result.authURL).toBe('https://auth.itunes.apple.com/auth/v1/native/fast/');
  });

  it('falls back when authenticateAccount is missing', async () => {
    const xml = buildPlist({
      urlBag: {
        Ghostrider: 'YES',
        updateProduct: 'https://downloaddispatch.itunes.apple.com/up/updateProduct',
      },
    });
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        text: async () => xml,
      }),
    );

    const result = await fetchBag('aabbccddeeff');

    expect(result.authURL).toBe(defaultAuthURL);
    expect(result.updateURL).toBe('https://downloaddispatch.itunes.apple.com/up/updateProduct');
  });

  it('falls back when bag proxy returns non-OK', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 502,
        statusText: 'Bad Gateway',
        json: async () => ({ error: 'upstream failed' }),
      }),
    );

    const result = await fetchBag('aabbccddeeff');

    expect(result.authURL).toBe(defaultAuthURL);
  });

  describe('normalizeAuthURL', () => {
    it('appends /fast/ to a bare native auth endpoint', () => {
      expect(normalizeAuthURL('https://auth.itunes.apple.com/auth/v1/native')).toBe(
        'https://auth.itunes.apple.com/auth/v1/native/fast/',
      );
    });

    it('adds the trailing slash when /fast is already present', () => {
      expect(normalizeAuthURL('https://auth.itunes.apple.com/auth/v1/native/fast')).toBe(
        'https://auth.itunes.apple.com/auth/v1/native/fast/',
      );
    });

    it('is idempotent on an already-normalized endpoint', () => {
      expect(normalizeAuthURL('https://auth.itunes.apple.com/auth/v1/native/fast/')).toBe(
        'https://auth.itunes.apple.com/auth/v1/native/fast/',
      );
    });

    it.each(['buy.itunes.apple.com', 'p25-buy.itunes.apple.com'])(
      'keeps the legacy path bare on %s without losing opaque queries',
      (host) => {
        const legacy = `https://${host}/WebObjects/MZFinance.woa/wa/authenticate?routing=opaque&guid=aabbccddeeff`;
        const slash = `https://${host}/WebObjects/MZFinance.woa/wa/authenticate/?routing=opaque&guid=aabbccddeeff`;
        expect(normalizeAuthURL(legacy)).toBe(legacy);
        // The bare path is the one Apple accepts; a trailing slash answers 204/404.
        expect(normalizeAuthURL(slash)).toBe(legacy);
      },
    );

    it('does not rewrite unrelated paths or hosts', () => {
      for (const endpoint of [
        'https://buy.itunes.apple.com/WebObjects/MZFinance.woa/wa/purchase',
        'https://example.invalid/WebObjects/MZFinance.woa/wa/authenticate',
      ]) {
        expect(normalizeAuthURL(endpoint)).toBe(endpoint);
      }
    });
  });
});
