import { describe, expect, it } from 'vitest';
import { shopDomain } from './shop-resolver';

describe('shopDomain', () => {
  it('writes a host as shops store their domain', () => {
    expect(shopDomain('Shop.Example.CH')).toBe('shop.example.ch');
    expect(shopDomain('shop.example.ch:3000')).toBe('shop.example.ch');
    expect(shopDomain('shop.example.ch.')).toBe('shop.example.ch');
  });

  it('drops .localhost, for development', () => {
    expect(shopDomain('shop.example.ch.localhost:3000')).toBe(
      'shop.example.ch',
    );
  });

  it('answers null for what is no shop domain', () => {
    expect(shopDomain('localhost:3000')).toBeNull();
    expect(shopDomain('127.0.0.1')).toBeNull();
    expect(shopDomain('')).toBeNull();
    expect(shopDomain('shop.example.ch/../x')).toBeNull();
    expect(shopDomain('a b.ch')).toBeNull();
  });
});
