import {
  createParamDecorator,
  ForbiddenException,
  type ExecutionContext,
} from '@nestjs/common';
import {
  memberPermissions,
  type Customer,
  type CustomerAccount,
  type Organization,
  type OrganizationPermission,
} from '@ecomshop/shared';
import type {
  CustomerRow,
  OrganizationMemberRow,
  OrganizationRow,
} from '../db/schema.js';

/** The signed-in customer of a request, with their organization. */
export type AccountContext = {
  customer: CustomerRow;
  member: OrganizationMemberRow;
  organization: OrganizationRow;
  permissions: OrganizationPermission[];
};

export function accountContext(
  customer: CustomerRow,
  member: OrganizationMemberRow,
  organization: OrganizationRow,
): AccountContext {
  return {
    customer,
    member,
    organization,
    // An inactive member may do nothing in the organization.
    permissions: member.active
      ? memberPermissions(member.role, member.permissions)
      : [],
  };
}

/** 403 unless the member has every one of these. */
export function requirePermission(
  context: AccountContext,
  ...permissions: OrganizationPermission[]
): void {
  for (const permission of permissions) {
    if (!context.permissions.includes(permission)) {
      throw new ForbiddenException('You are not allowed to do this');
    }
  }
}

export function toCustomer(row: CustomerRow): Customer {
  return {
    id: row.id,
    email: row.email,
    firstName: row.firstName,
    lastName: row.lastName,
  };
}

export function toOrganization(row: OrganizationRow): Organization {
  return {
    id: row.id,
    shopId: row.shopId,
    name: row.name,
    taxId: row.taxId,
    status: row.status,
    billing: row.billing,
    createdAt: row.createdAt.toISOString(),
  };
}

export function toAccount(context: AccountContext): CustomerAccount {
  return {
    customer: toCustomer(context.customer),
    organization: toOrganization(context.organization),
    role: context.member.role,
    permissions: context.permissions,
    canOrder:
      context.organization.status === 'active' &&
      context.permissions.includes('placeOrders'),
  };
}

/** The request's signed-in customer (set by CustomerGuard). */
export const Account = createParamDecorator(
  (_: unknown, context: ExecutionContext): AccountContext =>
    context.switchToHttp().getRequest<{ account: AccountContext }>().account,
);
