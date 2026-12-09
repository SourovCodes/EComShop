import { BadRequestException } from '@nestjs/common';

/** Reads `?archived=true|false`: lists show active rows unless asked. */
export function parseArchived(value: string | undefined): boolean {
  if (value === undefined || value === 'false') return false;
  if (value === 'true') return true;
  throw new BadRequestException('archived must be true or false');
}
