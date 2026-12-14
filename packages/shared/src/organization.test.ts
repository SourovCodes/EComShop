import { describe, expect, it } from 'vitest';
import {
  memberPermissions,
  memberUpdateSchema,
  ORGANIZATION_PERMISSIONS,
  organizationRegistrationSchema,
} from './organization.js';

describe('memberPermissions', () => {
  it('gives an admin everything and a member only ordering', () => {
    expect(memberPermissions('admin')).toEqual([...ORGANIZATION_PERMISSIONS]);
    expect(memberPermissions('member')).toEqual(['placeOrders']);
  });

  it("applies a member's own changes to the role", () => {
    expect(
      memberPermissions('member', {
        placeOrders: false,
        viewOrganizationOrders: true,
      }),
    ).toEqual(['viewOrganizationOrders']);
    expect(memberPermissions('admin', { manageBilling: false })).not.toContain(
      'manageBilling',
    );
  });
});

const address = {
  firstName: 'Anna',
  lastName: 'Muster',
  company: '',
  street: 'Schulweg 1',
  street2: '',
  postcode: '4142',
  city: 'Münchenstein',
  country: 'CH',
  phone: '',
};

describe('organizationRegistrationSchema', () => {
  const valid = {
    organization: {
      name: ' Schule Muster ',
      taxId: '',
      billing: { ...address, email: 'Rechnung@Schule.example ' },
    },
    user: {
      firstName: 'Anna',
      lastName: 'Muster',
      email: ' Anna@Schule.example',
      password: 'ein langes passwort',
    },
  };

  it('trims, and lower-cases the emails', () => {
    const data = organizationRegistrationSchema.parse(valid);
    expect(data.organization.name).toBe('Schule Muster');
    expect(data.organization.billing.email).toBe('rechnung@schule.example');
    expect(data.user.email).toBe('anna@schule.example');
  });

  it('refuses a short password, a missing street, an unknown country', () => {
    const bad = (change: (value: typeof valid) => void) => {
      const copy = structuredClone(valid);
      change(copy);
      return organizationRegistrationSchema.safeParse(copy).success;
    };
    expect(bad((v) => (v.user.password = 'kurz'))).toBe(false);
    expect(bad((v) => (v.organization.billing.street = ' '))).toBe(false);
    expect(bad((v) => (v.organization.billing.country = 'US'))).toBe(false);
  });
});

describe('memberUpdateSchema', () => {
  it('takes only known permissions', () => {
    const input = { role: 'member', active: true, locationIds: null };
    expect(
      memberUpdateSchema.safeParse({
        ...input,
        permissions: { placeOrders: false },
      }).success,
    ).toBe(true);
    expect(
      memberUpdateSchema.safeParse({ ...input, permissions: { fly: true } })
        .success,
    ).toBe(false);
  });
});
