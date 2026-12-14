/**
 * The shop this app is the storefront of: its short name, as set on the
 * shop in the admin. The API answers the shop for it.
 */
export const SHOP_KEY = '3ag-education';

/** How to reach the shop: shown in the header, the footer and on products. */
export const CONTACT = {
  phone: '061 683 47 57',
  /** When the phone is answered. */
  phoneHours: 'Mo. - Fr. 9-15 Uhr',
  email: 'shop@3ag.education',
  address: 'Tramstrasse 66, 4142 Münchenstein',
};
export type Contact = typeof CONTACT;

/** A phone number as a tel: link takes it. */
export function phoneHref(phone: string): string {
  return `tel:${phone.replace(/[^\d+]/g, '')}`;
}
