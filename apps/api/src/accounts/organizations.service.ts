import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import {
  memberPermissions,
  ORGANIZATION_LOCATIONS_MAX,
  ORGANIZATION_MEMBERS_MAX,
  type InvitationInputData,
  type LocationInputData,
  type MemberUpdateData,
  type Organization,
  type OrganizationDetail,
  type OrganizationInvitation,
  type OrganizationListQueryData,
  type OrganizationLocation,
  type OrganizationMember,
  type OrganizationPage,
  type OrganizationStatus,
  type OrganizationUpdateData,
} from '@ecomshop/shared';
import { and, asc, count, desc, eq, ilike, ne, or, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import {
  customers,
  organizationInvitations,
  organizationLocations,
  organizationMembers,
  organizations,
  shops,
  type CustomerRow,
  type OrganizationInvitationRow,
  type OrganizationLocationRow,
  type OrganizationMemberRow,
  type OrganizationRow,
} from '../db/schema.js';
import {
  requirePermission,
  toCustomer,
  toOrganization,
  type AccountContext,
} from './account-context.js';
import { AccountMailService } from './account-mail.service.js';
import { INVITATION_MS } from './accounts.service.js';
import { newToken, tokenHash } from './customer-sessions.service.js';

type Db = NodePgDatabase;
type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

const same = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);

function toLocation(row: OrganizationLocationRow): OrganizationLocation {
  return {
    id: row.id,
    name: row.name,
    isDefault: row.isDefault,
    ...row.address,
  };
}

function toMember(
  member: OrganizationMemberRow,
  customer: CustomerRow,
): OrganizationMember {
  return {
    id: member.id,
    customer: toCustomer(customer),
    role: member.role,
    active: member.active,
    overrides: member.permissions,
    permissions: member.active
      ? memberPermissions(member.role, member.permissions)
      : [],
    locationIds: member.locationIds,
  };
}

function toInvitation(row: OrganizationInvitationRow): OrganizationInvitation {
  return {
    id: row.id,
    email: row.email,
    role: row.role,
    expiresAt: row.expiresAt.toISOString(),
    expired: row.expiresAt.getTime() <= Date.now(),
  };
}

/** `%` and `_` in a search count as text. */
const likeText = (text: string) => `%${text.replace(/[\\%_]/g, '\\$&')}%`;

/**
 * An organization's own data, as its members manage it from the
 * storefront (each method checks the member's permission), and as the
 * shop sees and approves it from the admin.
 */
@Injectable()
export class OrganizationsService {
  constructor(
    @InjectDrizzle() private readonly db: NodePgDatabase,
    private readonly mail: AccountMailService,
  ) {}

  /** Locks the organization's row: one change to what is in it at a time. */
  private async lock(tx: Tx, organizationId: string): Promise<OrganizationRow> {
    const [row] = await tx
      .select()
      .from(organizations)
      .where(eq(organizations.id, organizationId))
      .for('update');
    if (!row) throw new NotFoundException('Organization not found');
    return row;
  }

  /**
   * Name and tax number need manageOrganization, the billing address
   * manageBilling; a part the member may not change must come unchanged.
   */
  async update(
    context: AccountContext,
    input: OrganizationUpdateData,
  ): Promise<Organization> {
    const current = context.organization;
    if (input.name !== current.name || input.taxId !== current.taxId) {
      requirePermission(context, 'manageOrganization');
    }
    if (!same(input.billing, pickBilling(current))) {
      requirePermission(context, 'manageBilling');
    }
    const [row] = await this.db
      .update(organizations)
      .set({ name: input.name, taxId: input.taxId, billing: input.billing })
      .where(eq(organizations.id, current.id))
      .returning();
    return toOrganization(row);
  }

  // Delivery addresses.

  private locationRows(organizationId: string, db: Db | Tx = this.db) {
    return db
      .select()
      .from(organizationLocations)
      .where(eq(organizationLocations.organizationId, organizationId))
      .orderBy(
        desc(organizationLocations.isDefault),
        asc(organizationLocations.createdAt),
        asc(organizationLocations.id),
      );
  }

  /**
   * The addresses this member may have orders sent to: all of them, or
   * the ones they are limited to. Someone who manages them sees all.
   */
  async locations(context: AccountContext): Promise<OrganizationLocation[]> {
    const rows = await this.locationRows(context.organization.id);
    const allowed = context.permissions.includes('manageLocations')
      ? null
      : context.member.locationIds;
    return rows
      .filter((row) => !allowed || allowed.includes(row.id))
      .map(toLocation);
  }

  async createLocation(
    context: AccountContext,
    input: LocationInputData,
  ): Promise<OrganizationLocation> {
    requirePermission(context, 'manageLocations');
    const { name, isDefault, ...address } = input;
    return this.db.transaction(async (tx) => {
      const organization = await this.lock(tx, context.organization.id);
      const existing = await this.locationRows(organization.id, tx);
      if (existing.length >= ORGANIZATION_LOCATIONS_MAX) {
        throw new ConflictException(
          `An organization has at most ${ORGANIZATION_LOCATIONS_MAX} addresses`,
        );
      }
      // The first one is the default whatever was asked.
      const makeDefault = isDefault || existing.length === 0;
      if (makeDefault) await this.clearDefault(tx, organization.id);
      const [row] = await tx
        .insert(organizationLocations)
        .values({
          organizationId: organization.id,
          name,
          isDefault: makeDefault,
          address,
        })
        .returning();
      return toLocation(row);
    });
  }

  async updateLocation(
    context: AccountContext,
    id: string,
    input: LocationInputData,
  ): Promise<OrganizationLocation> {
    requirePermission(context, 'manageLocations');
    const { name, isDefault, ...address } = input;
    return this.db.transaction(async (tx) => {
      const organization = await this.lock(tx, context.organization.id);
      const existing = await this.locationRows(organization.id, tx);
      const current = existing.find((row) => row.id === id);
      if (!current) throw new NotFoundException('Address not found');
      // The default stays one until another address takes it over.
      const makeDefault = isDefault || current.isDefault;
      if (makeDefault) await this.clearDefault(tx, organization.id);
      const [row] = await tx
        .update(organizationLocations)
        .set({ name, isDefault: makeDefault, address })
        .where(eq(organizationLocations.id, id))
        .returning();
      return toLocation(row);
    });
  }

  /**
   * Members limited to it lose it (limited to nothing else: they can use
   * none); the oldest one left becomes the default if this was it.
   */
  async deleteLocation(context: AccountContext, id: string): Promise<void> {
    requirePermission(context, 'manageLocations');
    await this.db.transaction(async (tx) => {
      const organization = await this.lock(tx, context.organization.id);
      const [gone] = await tx
        .delete(organizationLocations)
        .where(
          and(
            eq(organizationLocations.id, id),
            eq(organizationLocations.organizationId, organization.id),
          ),
        )
        .returning();
      if (!gone) throw new NotFoundException('Address not found');
      await tx
        .update(organizationMembers)
        .set({
          locationIds: sql`array_remove(${organizationMembers.locationIds}, ${id}::uuid)`,
        })
        .where(
          and(
            eq(organizationMembers.organizationId, organization.id),
            sql`${id}::uuid = any(${organizationMembers.locationIds})`,
          ),
        );
      if (gone.isDefault) {
        const [next] = await tx
          .select({ id: organizationLocations.id })
          .from(organizationLocations)
          .where(eq(organizationLocations.organizationId, organization.id))
          .orderBy(
            asc(organizationLocations.createdAt),
            asc(organizationLocations.id),
          )
          .limit(1);
        if (next) {
          await tx
            .update(organizationLocations)
            .set({ isDefault: true })
            .where(eq(organizationLocations.id, next.id));
        }
      }
    });
  }

  private async clearDefault(tx: Tx, organizationId: string): Promise<void> {
    await tx
      .update(organizationLocations)
      .set({ isDefault: false })
      .where(
        and(
          eq(organizationLocations.organizationId, organizationId),
          eq(organizationLocations.isDefault, true),
        ),
      );
  }

  // Members.

  private async memberRows(organizationId: string, db: Db | Tx = this.db) {
    return db
      .select({ member: organizationMembers, customer: customers })
      .from(organizationMembers)
      .innerJoin(customers, eq(customers.id, organizationMembers.customerId))
      .where(eq(organizationMembers.organizationId, organizationId))
      .orderBy(
        asc(customers.lastName),
        asc(customers.firstName),
        asc(customers.id),
      );
  }

  async members(context: AccountContext): Promise<OrganizationMember[]> {
    requirePermission(context, 'manageMembers');
    const rows = await this.memberRows(context.organization.id);
    return rows.map((row) => toMember(row.member, row.customer));
  }

  /**
   * Sets a member's role, whether they are active, their own permissions
   * and addresses. 409 when it would leave no active admin who can manage
   * members (nobody could undo it).
   */
  async updateMember(
    context: AccountContext,
    memberId: string,
    input: MemberUpdateData,
  ): Promise<OrganizationMember> {
    requirePermission(context, 'manageMembers');
    return this.db.transaction(async (tx) => {
      const organization = await this.lock(tx, context.organization.id);
      const rows = await this.memberRows(organization.id, tx);
      const current = rows.find((row) => row.member.id === memberId);
      if (!current) throw new NotFoundException('Member not found');
      if (input.locationIds) {
        const known = new Set(
          (await this.locationRows(organization.id, tx)).map((row) => row.id),
        );
        if (input.locationIds.some((id) => !known.has(id))) {
          throw new BadRequestException('Unknown address');
        }
      }
      const next = {
        role: input.role,
        active: input.active,
        permissions: input.permissions,
        locationIds: input.locationIds ? [...new Set(input.locationIds)] : null,
      };
      this.requireManager(
        rows.map((row) =>
          row.member.id === memberId ? { ...row.member, ...next } : row.member,
        ),
      );
      const [member] = await tx
        .update(organizationMembers)
        .set(next)
        .where(eq(organizationMembers.id, memberId))
        .returning();
      return toMember(member, current.customer);
    });
  }

  /** Removes a member and their account (not yourself; 409 as above). */
  async removeMember(context: AccountContext, memberId: string): Promise<void> {
    requirePermission(context, 'manageMembers');
    if (memberId === context.member.id) {
      throw new ConflictException("You can't remove yourself");
    }
    await this.db.transaction(async (tx) => {
      const organization = await this.lock(tx, context.organization.id);
      const rows = await this.memberRows(organization.id, tx);
      const current = rows.find((row) => row.member.id === memberId);
      if (!current) throw new NotFoundException('Member not found');
      this.requireManager(
        rows.map((row) => row.member).filter((row) => row.id !== memberId),
      );
      // Their membership and sessions go with the account.
      await tx.delete(customers).where(eq(customers.id, current.customer.id));
    });
  }

  private requireManager(members: OrganizationMemberRow[]): void {
    const managed = members.some(
      (member) =>
        member.active &&
        memberPermissions(member.role, member.permissions).includes(
          'manageMembers',
        ),
    );
    if (!managed) {
      throw new ConflictException(
        'Someone active must still be able to manage the members',
      );
    }
  }

  // Invitations.

  private invitationRows(organizationId: string, db: Db | Tx = this.db) {
    return db
      .select()
      .from(organizationInvitations)
      .where(
        and(
          eq(organizationInvitations.organizationId, organizationId),
          eq(organizationInvitations.status, 'pending'),
        ),
      )
      .orderBy(
        desc(organizationInvitations.createdAt),
        asc(organizationInvitations.id),
      );
  }

  /** The open invitations, newest first. */
  async invitations(
    context: AccountContext,
  ): Promise<OrganizationInvitation[]> {
    requirePermission(context, 'inviteMembers');
    const rows = await this.invitationRows(context.organization.id);
    return rows.map(toInvitation);
  }

  /**
   * Invites someone by email. Inviting an admin also needs manageMembers.
   * 409 for an email that has an account in this shop or an open
   * invitation here. `sent` says whether the email went out.
   */
  async invite(
    context: AccountContext,
    input: InvitationInputData,
  ): Promise<OrganizationInvitation & { sent: boolean }> {
    requirePermission(context, 'inviteMembers');
    if (input.role === 'admin') requirePermission(context, 'manageMembers');
    if (context.organization.status === 'rejected') {
      throw new ForbiddenException('This organization was not approved');
    }
    const token = newToken();
    const row = await this.db.transaction(async (tx) => {
      const organization = await this.lock(tx, context.organization.id);
      const [taken] = await tx
        .select({ id: customers.id })
        .from(customers)
        .where(
          and(
            eq(customers.shopId, organization.shopId),
            eq(customers.email, input.email),
          ),
        );
      if (taken) {
        throw new ConflictException('This email already has an account');
      }
      const open = await this.invitationRows(organization.id, tx);
      if (open.some((invitation) => invitation.email === input.email)) {
        throw new ConflictException(
          'This email is already invited. Send the invitation again instead.',
        );
      }
      const [{ members }] = await tx
        .select({ members: count() })
        .from(organizationMembers)
        .where(eq(organizationMembers.organizationId, organization.id));
      if (members + open.length >= ORGANIZATION_MEMBERS_MAX) {
        throw new ConflictException(
          `An organization has at most ${ORGANIZATION_MEMBERS_MAX} members`,
        );
      }
      const [created] = await tx
        .insert(organizationInvitations)
        .values({
          organizationId: organization.id,
          email: input.email,
          role: input.role,
          tokenHash: tokenHash(token),
          expiresAt: new Date(Date.now() + INVITATION_MS),
          invitedBy: context.customer.id,
        })
        .returning();
      return created;
    });
    return {
      ...toInvitation(row),
      sent: await this.sendInvitation(context, row, token),
    };
  }

  /** A new link (the old one stops working) and the email again. */
  async resendInvitation(
    context: AccountContext,
    id: string,
  ): Promise<OrganizationInvitation & { sent: boolean }> {
    requirePermission(context, 'inviteMembers');
    const token = newToken();
    const [row] = await this.db
      .update(organizationInvitations)
      .set({
        tokenHash: tokenHash(token),
        expiresAt: new Date(Date.now() + INVITATION_MS),
      })
      .where(this.openInvitation(context, id))
      .returning();
    if (!row) throw new NotFoundException('Invitation not found');
    return {
      ...toInvitation(row),
      sent: await this.sendInvitation(context, row, token),
    };
  }

  /** Takes an invitation back: its link stops working. */
  async revokeInvitation(context: AccountContext, id: string): Promise<void> {
    requirePermission(context, 'inviteMembers');
    const [row] = await this.db
      .update(organizationInvitations)
      .set({ status: 'revoked' })
      .where(this.openInvitation(context, id))
      .returning({ id: organizationInvitations.id });
    if (!row) throw new NotFoundException('Invitation not found');
  }

  private openInvitation(context: AccountContext, id: string) {
    return and(
      eq(organizationInvitations.id, id),
      eq(organizationInvitations.organizationId, context.organization.id),
      eq(organizationInvitations.status, 'pending'),
    );
  }

  private async sendInvitation(
    context: AccountContext,
    invitation: OrganizationInvitationRow,
    token: string,
  ): Promise<boolean> {
    const [shop] = await this.db
      .select()
      .from(shops)
      .where(eq(shops.id, context.organization.shopId));
    return this.mail.invitation(shop, invitation.email, {
      organizationName: context.organization.name,
      invitedBy: `${context.customer.firstName} ${context.customer.lastName}`,
      token,
    });
  }

  // The shop's side (the admin).

  /** A shop's organizations: waiting ones first, then by name. */
  async list(
    shopId: string,
    query: OrganizationListQueryData,
  ): Promise<OrganizationPage> {
    const where = and(
      eq(organizations.shopId, shopId),
      query.status === 'all'
        ? undefined
        : eq(organizations.status, query.status),
      query.q
        ? or(
            ilike(organizations.name, likeText(query.q)),
            ilike(sql`${organizations.billing}->>'city'`, likeText(query.q)),
            ilike(sql`${organizations.billing}->>'email'`, likeText(query.q)),
          )
        : undefined,
    );
    const [rows, [{ total }]] = await Promise.all([
      this.db
        .select({
          organization: organizations,
          memberCount: sql<number>`(select count(*)::int from organization_members m where m.organization_id = organizations.id)`,
        })
        .from(organizations)
        .where(where)
        .orderBy(
          sql`(${organizations.status} = 'pending') desc`,
          sql`${organizations.name} collate natural_de`,
          asc(organizations.id),
        )
        .offset(query.offset)
        .limit(query.limit),
      this.db.select({ total: count() }).from(organizations).where(where),
    ]);
    const end = query.offset + rows.length;
    return {
      items: rows.map((row) => ({
        ...toOrganization(row.organization),
        memberCount: row.memberCount,
      })),
      total,
      nextOffset: end < total ? end : null,
    };
  }

  private async row(shopId: string, id: string): Promise<OrganizationRow> {
    const [row] = await this.db
      .select()
      .from(organizations)
      .where(and(eq(organizations.id, id), eq(organizations.shopId, shopId)));
    if (!row) throw new NotFoundException('Organization not found');
    return row;
  }

  async detail(shopId: string, id: string): Promise<OrganizationDetail> {
    const row = await this.row(shopId, id);
    const [members, locations, invitations] = await Promise.all([
      this.memberRows(id),
      this.locationRows(id),
      this.invitationRows(id),
    ]);
    return {
      ...toOrganization(row),
      members: members.map((m) => toMember(m.member, m.customer)),
      locations: locations.map(toLocation),
      invitations: invitations.map(toInvitation),
    };
  }

  /**
   * Approves, rejects, suspends or reopens an organization. Its admins
   * get an email when it becomes active from waiting or rejected, or is
   * rejected.
   */
  async setStatus(
    shopId: string,
    id: string,
    status: OrganizationStatus,
  ): Promise<OrganizationDetail> {
    const before = await this.row(shopId, id);
    const [changed] = await this.db
      .update(organizations)
      .set({ status })
      .where(and(eq(organizations.id, id), ne(organizations.status, status)))
      .returning({ id: organizations.id });
    const approved =
      status === 'active' &&
      (before.status === 'pending' || before.status === 'rejected');
    if (changed && (approved || status === 'rejected')) {
      const [shop] = await this.db
        .select()
        .from(shops)
        .where(eq(shops.id, shopId));
      const admins = (await this.memberRows(id))
        .filter((row) => row.member.role === 'admin' && row.member.active)
        .map((row) => row.customer.email);
      await this.mail.organizationDecided(shop, admins, {
        organizationName: before.name,
        approved,
      });
    }
    return this.detail(shopId, id);
  }
}

function pickBilling(row: OrganizationRow) {
  // In the schema's key order, so a JSON comparison is fair.
  const b = row.billing;
  return {
    firstName: b.firstName,
    lastName: b.lastName,
    company: b.company,
    street: b.street,
    street2: b.street2,
    postcode: b.postcode,
    city: b.city,
    country: b.country,
    phone: b.phone,
    email: b.email,
  };
}
