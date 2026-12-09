// Temporary sample data for building the admin UI. It is replaced by the
// shops and products API in a later step.
import type { Product, Shop } from '@ecomshop/shared';

export const sampleShops: Shop[] = [
  {
    id: 'shop-home',
    name: 'Home Shop',
    type: 'b2c',
    domain: 'home-shop.example.ch',
    paymentMethods: ['invoice'],
    headerVariant: 'default',
    footerVariant: 'default',
  },
  {
    id: 'shop-office',
    name: 'Office Supply',
    type: 'b2b',
    domain: 'office-supply.example.ch',
    paymentMethods: ['invoice'],
    headerVariant: 'default',
    footerVariant: 'default',
  },
  {
    id: 'shop-school',
    name: 'School Store',
    type: 'edu',
    domain: 'school-store.example.ch',
    paymentMethods: ['card', 'twint', 'invoice'],
    headerVariant: 'default',
    footerVariant: 'default',
  },
];

export const sampleProducts: Product[] = [
  {
    id: 'p1',
    sku: 'NB-A5-DOT',
    name: 'A5 dotted notebook',
    description: '',
    prices: { b2c: 1290, b2b: 990, edu: 850 },
    stock: 240,
    shopIds: ['shop-home', 'shop-office', 'shop-school'],
  },
  {
    id: 'p2',
    sku: 'PEN-GEL-BLK',
    name: 'Gel pen, black (10 pack)',
    description: '',
    prices: { b2c: 1490, b2b: 1150, edu: 990 },
    stock: 18,
    shopIds: ['shop-office', 'shop-school'],
  },
  {
    id: 'p3',
    sku: 'DESK-LAMP-LED',
    name: 'LED desk lamp',
    description: '',
    prices: { b2c: 5900, b2b: 4790, edu: 4500 },
    stock: 0,
    shopIds: ['shop-home', 'shop-office'],
  },
  {
    id: 'p4',
    sku: 'CALC-SCI-82',
    name: 'Scientific calculator',
    description: '',
    prices: { b2c: 3490, b2b: 2890, edu: 2490 },
    stock: 75,
    shopIds: ['shop-school'],
  },
  {
    id: 'p5',
    sku: 'BAG-LAPTOP-15',
    name: 'Laptop bag 15"',
    description: '',
    prices: { b2c: 7900, b2b: 6490, edu: 5990 },
    stock: 9,
    shopIds: ['shop-home', 'shop-office', 'shop-school'],
  },
  {
    id: 'p6',
    sku: 'PAPER-A4-500',
    name: 'Copy paper A4, 500 sheets',
    description: '',
    prices: { b2c: 890, b2b: 650, edu: 620 },
    stock: 1200,
    shopIds: ['shop-office', 'shop-school'],
  },
  {
    id: 'p7',
    sku: 'MUG-LOGO',
    name: 'Ceramic mug',
    description: '',
    prices: { b2c: 1800, b2b: 1400, edu: 1400 },
    stock: 54,
    shopIds: [],
  },
];
