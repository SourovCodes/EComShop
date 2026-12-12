import {
  isLocalAddress,
  isTestSite,
  wordpressWriteAccess,
} from './wordpress-writes.js';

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

  it('knows the addresses WordPress won’t fetch pictures from', () => {
    for (const address of [
      'http://localhost:4000/media/a.jpg',
      'http://127.0.0.1/a.jpg',
      'http://[::1]/a.jpg',
      'http://192.168.1.5/a.jpg',
      'http://172.20.0.3/a.jpg',
      'http://api.localhost/a.jpg',
    ]) {
      expect(isLocalAddress(address)).toBe(true);
    }
    expect(isLocalAddress('https://ecomshop-media.sourov.me/a.jpg')).toBe(
      false,
    );
    expect(isLocalAddress('http://172.32.0.1/a.jpg')).toBe(false);
  });
});
