import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { apiRequest } from '../src/api/client';

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

describe('API client session handling', () => {
  const originalFetch = globalThis.fetch;
  const originalDocument = (globalThis as any).document;

  beforeEach(() => {
    Object.defineProperty(globalThis, 'document', {
      value: { cookie: 'theme=dark; tracker_csrf=csrf-value-123; other=x' },
      configurable: true,
      writable: true,
    });
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    Object.defineProperty(globalThis, 'document', { value: originalDocument, configurable: true, writable: true });
  });

  it('never stores credentials in browser-accessible storage', () => {
    const source =
      readFileSync('src/api/client.ts', 'utf8') +
      readFileSync('src/context/AuthContext.tsx', 'utf8') +
      readFileSync('src/context/RealtimeContext.tsx', 'utf8');
    // The session is an HttpOnly cookie: the client must not persist a token or attach one by hand.
    expect(source).not.toMatch(/localStorage\.setItem\(\s*['"]token['"]/);
    expect(source).not.toMatch(/localStorage\.setItem\(\s*['"]user['"]/);
    expect(source).not.toMatch(/sessionStorage\.(get|set|remove)Item/);
    expect(source).not.toMatch(/Authorization/);
    expect(source).not.toMatch(/Bearer/);
  });

  it('sends the CSRF double-submit token on mutating requests only', async () => {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    globalThis.fetch = vi.fn(async (url, init) => {
      calls.push({ url: String(url), init });
      return jsonResponse({ ok: true });
    }) as unknown as typeof fetch;

    await apiRequest('/items', { method: 'POST', body: JSON.stringify({ a: 1 }) });
    await apiRequest('/items');
    await apiRequest('/items/1', { method: 'DELETE' });

    const [post, get, del] = calls;
    expect((post.init.headers as Record<string, string>)['X-CSRF-Token']).toBe('csrf-value-123');
    expect(post.init.credentials).toBe('same-origin');
    expect((get.init.headers as Record<string, string>)['X-CSRF-Token']).toBeUndefined();
    expect((del.init.headers as Record<string, string>)['X-CSRF-Token']).toBe('csrf-value-123');
    expect(JSON.stringify(calls)).not.toMatch(/Bearer|Authorization/);
  });

  it('does not send a CSRF header when no cookie was issued', async () => {
    Object.defineProperty(globalThis, 'document', { value: { cookie: '' }, configurable: true, writable: true });
    let sent: RequestInit | undefined;
    globalThis.fetch = vi.fn(async (_url, init) => {
      sent = init;
      return jsonResponse({ ok: true });
    }) as unknown as typeof fetch;
    await apiRequest('/items', { method: 'POST', body: '{}' });
    expect((sent!.headers as Record<string, string>)['X-CSRF-Token']).toBeUndefined();
  });

  it('surfaces server messages for validation and password-policy errors', async () => {
    globalThis.fetch = vi.fn(async () =>
      jsonResponse(
        {
          detail: {
            code: 'PASSWORD_POLICY',
            message: 'Password does not meet the security policy.',
            violations: ['be at least 10 characters long'],
          },
        },
        422,
      ),
    ) as unknown as typeof fetch;
    const policyError: any = await apiRequest('/auth/change-password', { method: 'POST', body: '{}' }).catch((e) => e);
    expect(policyError.status).toBe(422);
    expect(policyError.message).toContain('Password does not meet the security policy.');
    expect(policyError.message).toContain('be at least 10 characters long');

    globalThis.fetch = vi.fn(async () =>
      jsonResponse(
        { detail: [{ loc: ['body', 'username'], msg: 'String should have at most 100 characters', type: 'string_too_long' }] },
        422,
      ),
    ) as unknown as typeof fetch;
    const validationError: any = await apiRequest('/auth/login', { method: 'POST', body: '{}' }).catch((e) => e);
    expect(validationError.status).toBe(422);
    expect(validationError.message).toContain('at most 100 characters');
  });
});

describe('Document hardening', () => {
  it('ships no inline script so a strict CSP can be applied', () => {
    const html = readFileSync('index.html', 'utf8');
    expect(html).not.toMatch(/<script>\s*[\s\S]*?<\/script>/);
    expect(html).toMatch(/<script src="\/theme-init\.js"><\/script>/);
  });

  it('uses a strict production policy without inline or eval scripts', () => {
    const nginx = readFileSync('nginx.conf', 'utf8');
    const csp = nginx.match(/Content-Security-Policy\s+"([^"]+)"/)?.[1] ?? '';
    const directives = Object.fromEntries(csp.split('; ').map((d) => d.split(' ', 1).concat(d.substring(d.indexOf(' ') + 1))));
    expect(directives['script-src']).toBe("'self'");
    expect(directives['frame-ancestors']).toBe("'none'");
    expect(directives['object-src']).toBe("'none'");
    expect(csp).not.toContain('unsafe-eval');
    expect(csp).not.toContain('*');
    // Inline styles are allowed for Tailwind and runtime style attributes only.
    expect(directives['style-src']).toBe("'self' 'unsafe-inline'");
  });
});
