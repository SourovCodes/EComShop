// Manufacturers: imported from Kontor (the CRM) only; nothing here creates,
// renames or deletes them, but each may be given a picture (its logo). A
// product may have one (`manufacturerId`).
import type { CategoryImage } from './category.js';

/** A manufacturer's picture: made and checked like a category's. */
export type ManufacturerImage = CategoryImage;

/** The longest manufacturer name kept (a longer one is cut, with a warning). */
export const MANUFACTURER_NAME_MAX = 200;

/** A manufacturer, as GET /manufacturers lists them (by name). */
export type Manufacturer = {
  id: string;
  /** Kontor's id, as sent ("075" and "75" are different ones). */
  kontorId: string;
  name: string;
  /**
   * False when Kontor no longer has it but products here still use it, so
   * the sync kept it.
   */
  inKontor: boolean;
  /** Products that have it. */
  productCount: number;
  /** Set with PUT /manufacturers/:id/image; the sync never changes it. */
  image: ManufacturerImage | null;
};
