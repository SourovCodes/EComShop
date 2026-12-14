import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { PasswordHasher } from '@nestjs/authentication';
import { InjectDrizzle } from '@nestjs/drizzle';
import {
  INVITATION_DAYS,
  ORGANIZATION_MEMBERS_MAX,
  PASSWORD_RESET_HOURS,
  type Address,
  type CustomerAccount,
  type CustomerPasswordChangeData,
  type CustomerProfileData,
  type CustomerSignIn,
  type CustomerSignInData,
  type InvitationAcceptData,
  type InvitationPreview,
  type OrganizationRegistrationData,
  type PasswordResetData,
} from '@ecomshop/shared';
import { and, count, eq, gt, isNull } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { pgErrorCode, UNIQUE_VIOLATION } from '../catalog/db-errors.js';
import {
  customerPasswordResets,
  customers,
  organizationInvitations,
  organizationLocations,
  organizationMembers,
  organizations,
  shops,
  type ShopRow,
} from '../db/schema.js';
import {
  accountContext,
  toAccount,
  type AccountContext,
} from './account-context.js';
import { AccountMailService } from './account-mail.service.js';
import {
  CustomerSessionsService,
  newToken,
  tokenHash,
} from './customer-sessions.service.js';

const HOUR = 60 * 60 * 1000;
export const INVITATION_MS = INVITATION_DAYS * 24 * HOUR;

const emailTaken = () =>
  new ConflictException('There is already an account with this email');

/**
 * Customers' own accounts in a shop: signing up with an organization,
 * signing in and out, joining by invitation, their name and password.
 */
@Injectable()
export class AccountsService {
  constructor(
    @InjectDrizzle() private readonly db: NodePgDatabase,
    private readonly hasher: PasswordHasher,
    private readonly sessions: CustomerSessionsService,
    private readonly mail: AccountMailService,
  ) {}

  async shop(shopId: string): Promise<ShopRow> {
    const [shop] = await this.db
      .select()
      .from(shops)
      .where(eq(shops.id, shopId));
    if (!shop) throw new NotFoundException('Shop not found');
    return shop;
  }

  /**
   * A new organization (waiting for the shop's approval) with its first
   * admin and, from its billing address, its first delivery address.
   * Signs the admin in; they can order once the organization is active.
   */
  async register(
    shopId: string,
    input: OrganizationRegistrationData,
  ): Promise<CustomerSignIn> {
    const shop = await this.shop(shopId);
    const passwordHash = await this.hasher.hash(input.user.password);
    const { email: _billingEmail, ...address } = input.organization.billing;
    const context = await this.db
      .transaction(async (tx) => {
        const [customer] = await tx
          .insert(customers)
          .values({
            shopId,
            email: input.user.email,
            firstName: input.user.firstName,
            lastName: input.user.lastName,
            passwordHash,
          })
          .returning();
        const [organization] = await tx
          .insert(organizations)
          .values({
            shopId,
            name: input.organization.name,
            taxId: input.organization.taxId,
            billing: input.organization.billing,
          })
          .returning();
        const [member] = await tx
          .insert(organizationMembers)
          .values({
            organizationId: organization.id,
            customerId: customer.id,
            role: 'admin',
          })
          .returning();
        await tx.insert(organizationLocations).values({
          organizationId: organization.id,
          name: address.city,
          isDefault: true,
          address: address satisfies Address,
        });
        return accountContext(customer, member, organization);
      })
      .catch((error: unknown) => {
        throw pgErrorCode(error) === UNIQUE_VIOLATION ? emailTaken() : error;
      });
    await this.mail.registrationReceived(shop, input.user.email, {
      firstName: input.user.firstName,
      organizationName: input.organization.name,
    });
    await this.mail.newOrganization(shop, {
      name: input.organization.name,
      city: input.organization.billing.city,
      contact: `${input.user.firstName} ${input.user.lastName}`,
      email: input.user.email,
    });
    return this.signedIn(context);
  }

  /**
   * The same answer and timing for an unknown email and a wrong password,
   * so neither says which accounts exist.
   */
  async signIn(
    shopId: string,
    input: CustomerSignInData,
  ): Promise<CustomerSignIn> {
    const [row] = await this.db
      .select({
        customer: customers,
        member: organizationMembers,
        organization: organizations,
      })
      .from(customers)
      .innerJoin(
        organizationMembers,
        eq(organizationMembers.customerId, customers.id),
      )
      .innerJoin(
        organizations,
        eq(organizations.id, organizationMembers.organizationId),
      )
      .where(
        and(eq(customers.shopId, shopId), eq(customers.email, input.email)),
      );
    // An unknown customer is checked against a dummy hash: same time.
    const valid = await this.hasher.verify(
      input.password,
      row?.customer.passwordHash,
    );
    if (!row || !valid) {
      throw new UnauthorizedException('Wrong email or password');
    }
    if (this.hasher.needsRehash(row.customer.passwordHash)) {
      await this.db
        .update(customers)
        .set({ passwordHash: await this.hasher.hash(input.password) })
        .where(eq(customers.id, row.customer.id));
    }
    return this.signedIn(
      accountContext(row.customer, row.member, row.organization),
    );
  }

  private async signedIn(context: AccountContext): Promise<CustomerSignIn> {
    return {
      token: await this.sessions.start(context.customer.id),
      account: toAccount(context),
    };
  }

  async updateProfile(
    context: AccountContext,
    input: CustomerProfileData,
  ): Promise<CustomerAccount> {
    const [customer] = await this.db
      .update(customers)
      .set({ firstName: input.firstName, lastName: input.lastName })
      .where(eq(customers.id, context.customer.id))
      .returning();
    return toAccount({ ...context, customer });
  }

  /** 400 for a wrong current password. Ends their other sessions. */
  async changePassword(
    context: AccountContext,
    token: string,
    input: CustomerPasswordChangeData,
  ): Promise<void> {
    if (
      !(await this.hasher.verify(
        input.currentPassword,
        context.customer.passwordHash,
      ))
    ) {
      throw new BadRequestException('The current password is wrong');
    }
    await this.db
      .update(customers)
      .set({ passwordHash: await this.hasher.hash(input.newPassword) })
      .where(eq(customers.id, context.customer.id));
    await this.sessions.endAll(context.customer.id, token);
  }

  /**
   * Emails a link to set a new password, if the email has an account.
   * Says nothing either way.
   */
  async forgotPassword(shopId: string, email: string): Promise<void> {
    const shop = await this.shop(shopId);
    const [customer] = await this.db
      .select()
      .from(customers)
      .where(and(eq(customers.shopId, shopId), eq(customers.email, email)));
    if (!customer) return;
    const token = newToken();
    await this.db.transaction(async (tx) => {
      // One link at a time: asking again ends the earlier one.
      await tx
        .delete(customerPasswordResets)
        .where(eq(customerPasswordResets.customerId, customer.id));
      await tx.insert(customerPasswordResets).values({
        customerId: customer.id,
        tokenHash: tokenHash(token),
        expiresAt: new Date(Date.now() + PASSWORD_RESET_HOURS * HOUR),
      });
    });
    await this.mail.passwordReset(shop, customer.email, {
      firstName: customer.firstName,
      token,
    });
  }

  /** Sets the password from an emailed link (400 when used or too old). */
  async resetPassword(shopId: string, input: PasswordResetData): Promise<void> {
    const passwordHash = await this.hasher.hash(input.password);
    const customerId = await this.db.transaction(async (tx) => {
      // Marked used in the same statement, so a link works once.
      const [reset] = await tx
        .update(customerPasswordResets)
        .set({ usedAt: new Date() })
        .where(
          and(
            eq(customerPasswordResets.tokenHash, tokenHash(input.token)),
            isNull(customerPasswordResets.usedAt),
            gt(customerPasswordResets.expiresAt, new Date()),
          ),
        )
        .returning();
      if (!reset) return null;
      const [customer] = await tx
        .update(customers)
        .set({ passwordHash })
        .where(
          and(eq(customers.id, reset.customerId), eq(customers.shopId, shopId)),
        )
        .returning({ id: customers.id });
      if (!customer) throw new BadRequestException(LINK_INVALID);
      return customer.id;
    });
    if (!customerId) throw new BadRequestException(LINK_INVALID);
    await this.sessions.endAll(customerId);
  }

  /** An open invitation by its token, with its organization (404). */
  private async openInvitation(shopId: string, token: string, db = this.db) {
    const [row] = await db
      .select({
        invitation: organizationInvitations,
        organization: organizations,
      })
      .from(organizationInvitations)
      .innerJoin(
        organizations,
        eq(organizations.id, organizationInvitations.organizationId),
      )
      .where(
        and(
          eq(organizationInvitations.tokenHash, tokenHash(token)),
          eq(organizationInvitations.status, 'pending'),
          gt(organizationInvitations.expiresAt, new Date()),
          eq(organizations.shopId, shopId),
        ),
      );
    if (!row || row.organization.status === 'rejected') {
      throw new NotFoundException(
        'This invitation is no longer valid. Ask for a new one.',
      );
    }
    return row;
  }

  /** What an invitation's link shows before it is accepted. */
  async invitation(shopId: string, token: string): Promise<InvitationPreview> {
    const { invitation, organization } = await this.openInvitation(
      shopId,
      token,
    );
    return {
      organizationName: organization.name,
      email: invitation.email,
      role: invitation.role,
    };
  }

  /**
   * Makes the invited person a customer and member, with the invitation's
   * email (the link proves it is theirs), and signs them in.
   */
  async acceptInvitation(
    shopId: string,
    input: InvitationAcceptData,
  ): Promise<CustomerSignIn> {
    const passwordHash = await this.hasher.hash(input.password);
    const context = await this.db
      .transaction(async (tx) => {
        const { invitation } = await this.openInvitation(
          shopId,
          input.token,
          tx,
        );
        // Locks the organization: its members are counted and changed.
        const [organization] = await tx
          .select()
          .from(organizations)
          .where(eq(organizations.id, invitation.organizationId))
          .for('update');
        const [used] = await tx
          .update(organizationInvitations)
          .set({ status: 'accepted' })
          .where(
            and(
              eq(organizationInvitations.id, invitation.id),
              eq(organizationInvitations.status, 'pending'),
            ),
          )
          .returning({ id: organizationInvitations.id });
        if (!used) throw new NotFoundException('This invitation was used');
        const [{ members }] = await tx
          .select({ members: count() })
          .from(organizationMembers)
          .where(eq(organizationMembers.organizationId, organization.id));
        if (members >= ORGANIZATION_MEMBERS_MAX) {
          throw new ConflictException('This organization is full');
        }
        const [customer] = await tx
          .insert(customers)
          .values({
            shopId,
            email: invitation.email,
            firstName: input.firstName,
            lastName: input.lastName,
            passwordHash,
          })
          .returning();
        const [member] = await tx
          .insert(organizationMembers)
          .values({
            organizationId: organization.id,
            customerId: customer.id,
            role: invitation.role,
          })
          .returning();
        return accountContext(customer, member, organization);
      })
      .catch((error: unknown) => {
        throw pgErrorCode(error) === UNIQUE_VIOLATION ? emailTaken() : error;
      });
    return this.signedIn(context);
  }
}

const LINK_INVALID =
  'This link is no longer valid. Ask for a new one to set your password.';
