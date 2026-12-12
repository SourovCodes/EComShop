import { isTestSite, wordpressWriteAccess } from './wordpress-writes.js';

const settings = (values: Record<string, string>) => ({
  get: (name: string) => values[name],
});
const live = settings({ NODE_ENV: 'production', WORDPRESS_WRITES: 'on' });

describe('wordpressWriteAccess', () => {
  it('lets .local test sites be written to, whatever the settings', () => {
    expect(wordpressWriteAccess('http://shop.local', settings({}))).toBe(
      'test-site',
    );
    expect(wordpressWriteAccess('https://my.shop.LOCAL/wp', settings({}))).toBe(
      'test-site',
    );
  });

  it('lets other sites be written to only from the live API', () => {
    const url = 'https://shop.example.ch';
    expect(wordpressWriteAccess(url, live)).toBe('live');
    expect(wordpressWriteAccess(url, settings({}))).toBe('off');
    expect(
      wordpressWriteAccess(url, settings({ WORDPRESS_WRITES: 'on' })),
    ).toBe('off');
    expect(
      wordpressWriteAccess(url, settings({ NODE_ENV: 'production' })),
    ).toBe('off');
  });

  it('takes only an address ending in .local as a test site', () => {
    expect(isTestSite('https://shop.local.example.ch')).toBe(false);
    expect(isTestSite('https://shoplocal')).toBe(false);
    expect(isTestSite('https://shop.locals')).toBe(false);
    expect(isTestSite('not a url')).toBe(false);
  });
});
