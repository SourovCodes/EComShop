import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Req,
  StandardSchemaValidationPipe,
  UseGuards,
} from '@nestjs/common';
import { Public } from '@nestjs/authentication';
import { ThrottlerGuard } from '@nestjs/throttler';
import {
  customerPasswordChangeSchema,
  customerProfileSchema,
  customerSignInSchema,
  invitationAcceptSchema,
  invitationInputSchema,
  locationInputSchema,
  memberUpdateSchema,
  organizationRegistrationSchema,
  organizationUpdateSchema,
  passwordForgotSchema,
  passwordResetSchema,
  type CustomerAccount,
  type CustomerPasswordChangeData,
  type CustomerProfileData,
  type CustomerSignIn,
  type CustomerSignInData,
  type InvitationAcceptData,
  type InvitationInputData,
  type InvitationPreview,
  type LocationInputData,
  type MemberUpdateData,
  type Organization,
  type OrganizationInvitation,
  type OrganizationLocation,
  type OrganizationMember,
  type OrganizationRegistrationData,
  type OrganizationUpdateData,
  type PasswordResetData,
} from '@ecomshop/shared';
import { Account, toAccount, type AccountContext } from './account-context.js';
import { AccountsService } from './accounts.service.js';
import { CustomerGuard } from './customer.guard.js';
import { CustomerSessionsService } from './customer-sessions.service.js';
import { OrganizationsService } from './organizations.service.js';

const valid = <S>(schema: S) => ({
  schema,
  pipes: [new StandardSchemaValidationPipe()],
});
const uuid = new ParseUUIDPipe();

/**
 * Customers' accounts in a shop, called by that shop's storefront app
 * (never by browsers): signing up, in and out, and what a signed-in
 * member may see and change of their organization. `@Public()` only for
 * the admin's guard: the routes under CustomerGuard need a customer's
 * session (`Authorization: Bearer …`) of this shop.
 */
@Public()
@Controller('storefront/shops/:shopId/account')
export class AccountController {
  constructor(
    private readonly accounts: AccountsService,
    private readonly organizations: OrganizationsService,
    private readonly sessions: CustomerSessionsService,
  ) {}

  @UseGuards(ThrottlerGuard)
  @Post('register')
  register(
    @Param('shopId', uuid) shopId: string,
    @Body(valid(organizationRegistrationSchema))
    body: OrganizationRegistrationData,
  ): Promise<CustomerSignIn> {
    return this.accounts.register(shopId, body);
  }

  @UseGuards(ThrottlerGuard)
  @Post('sign-in')
  @HttpCode(200)
  signIn(
    @Param('shopId', uuid) shopId: string,
    @Body(valid(customerSignInSchema)) body: CustomerSignInData,
  ): Promise<CustomerSignIn> {
    return this.accounts.signIn(shopId, body);
  }

  /** 204 whether or not the email has an account. */
  @UseGuards(ThrottlerGuard)
  @Post('password/forgot')
  @HttpCode(204)
  forgotPassword(
    @Param('shopId', uuid) shopId: string,
    @Body(valid(passwordForgotSchema)) body: { email: string },
  ): Promise<void> {
    return this.accounts.forgotPassword(shopId, body.email);
  }

  @UseGuards(ThrottlerGuard)
  @Post('password/reset')
  @HttpCode(204)
  resetPassword(
    @Param('shopId', uuid) shopId: string,
    @Body(valid(passwordResetSchema)) body: PasswordResetData,
  ): Promise<void> {
    return this.accounts.resetPassword(shopId, body);
  }

  /** An invitation by the token of its link, sent in the body. */
  @UseGuards(ThrottlerGuard)
  @Post('invitations/preview')
  @HttpCode(200)
  invitation(
    @Param('shopId', uuid) shopId: string,
    @Body(valid(passwordResetSchema.pick({ token: true })))
    body: { token: string },
  ): Promise<InvitationPreview> {
    return this.accounts.invitation(shopId, body.token);
  }

  @UseGuards(ThrottlerGuard)
  @Post('invitations/accept')
  acceptInvitation(
    @Param('shopId', uuid) shopId: string,
    @Body(valid(invitationAcceptSchema)) body: InvitationAcceptData,
  ): Promise<CustomerSignIn> {
    return this.accounts.acceptInvitation(shopId, body);
  }

  // From here: signed-in customers.

  @UseGuards(CustomerGuard)
  @Get('me')
  me(@Account() account: AccountContext): CustomerAccount {
    return toAccount(account);
  }

  @UseGuards(CustomerGuard)
  @Post('sign-out')
  @HttpCode(204)
  signOut(@Req() request: { accountToken: string }): Promise<void> {
    return this.sessions.end(request.accountToken);
  }

  @UseGuards(CustomerGuard)
  @Put('profile')
  updateProfile(
    @Account() account: AccountContext,
    @Body(valid(customerProfileSchema)) body: CustomerProfileData,
  ): Promise<CustomerAccount> {
    return this.accounts.updateProfile(account, body);
  }

  @UseGuards(ThrottlerGuard, CustomerGuard)
  @Put('password')
  @HttpCode(204)
  changePassword(
    @Account() account: AccountContext,
    @Req() request: { accountToken: string },
    @Body(valid(customerPasswordChangeSchema)) body: CustomerPasswordChangeData,
  ): Promise<void> {
    return this.accounts.changePassword(account, request.accountToken, body);
  }

  @UseGuards(CustomerGuard)
  @Put('organization')
  updateOrganization(
    @Account() account: AccountContext,
    @Body(valid(organizationUpdateSchema)) body: OrganizationUpdateData,
  ): Promise<Organization> {
    return this.organizations.update(account, body);
  }

  @UseGuards(CustomerGuard)
  @Get('locations')
  locations(
    @Account() account: AccountContext,
  ): Promise<OrganizationLocation[]> {
    return this.organizations.locations(account);
  }

  @UseGuards(CustomerGuard)
  @Post('locations')
  createLocation(
    @Account() account: AccountContext,
    @Body(valid(locationInputSchema)) body: LocationInputData,
  ): Promise<OrganizationLocation> {
    return this.organizations.createLocation(account, body);
  }

  @UseGuards(CustomerGuard)
  @Put('locations/:id')
  updateLocation(
    @Account() account: AccountContext,
    @Param('id', uuid) id: string,
    @Body(valid(locationInputSchema)) body: LocationInputData,
  ): Promise<OrganizationLocation> {
    return this.organizations.updateLocation(account, id, body);
  }

  @UseGuards(CustomerGuard)
  @Delete('locations/:id')
  @HttpCode(204)
  deleteLocation(
    @Account() account: AccountContext,
    @Param('id', uuid) id: string,
  ): Promise<void> {
    return this.organizations.deleteLocation(account, id);
  }

  @UseGuards(CustomerGuard)
  @Get('members')
  members(@Account() account: AccountContext): Promise<OrganizationMember[]> {
    return this.organizations.members(account);
  }

  @UseGuards(CustomerGuard)
  @Put('members/:id')
  updateMember(
    @Account() account: AccountContext,
    @Param('id', uuid) id: string,
    @Body(valid(memberUpdateSchema)) body: MemberUpdateData,
  ): Promise<OrganizationMember> {
    return this.organizations.updateMember(account, id, body);
  }

  @UseGuards(CustomerGuard)
  @Delete('members/:id')
  @HttpCode(204)
  removeMember(
    @Account() account: AccountContext,
    @Param('id', uuid) id: string,
  ): Promise<void> {
    return this.organizations.removeMember(account, id);
  }

  @UseGuards(CustomerGuard)
  @Get('invitations')
  invitations(
    @Account() account: AccountContext,
  ): Promise<OrganizationInvitation[]> {
    return this.organizations.invitations(account);
  }

  @UseGuards(CustomerGuard)
  @Post('invitations')
  invite(
    @Account() account: AccountContext,
    @Body(valid(invitationInputSchema)) body: InvitationInputData,
  ): Promise<OrganizationInvitation & { sent: boolean }> {
    return this.organizations.invite(account, body);
  }

  @UseGuards(CustomerGuard)
  @Post('invitations/:id/resend')
  @HttpCode(200)
  resendInvitation(
    @Account() account: AccountContext,
    @Param('id', uuid) id: string,
  ): Promise<OrganizationInvitation & { sent: boolean }> {
    return this.organizations.resendInvitation(account, id);
  }

  @UseGuards(CustomerGuard)
  @Delete('invitations/:id')
  @HttpCode(204)
  revokeInvitation(
    @Account() account: AccountContext,
    @Param('id', uuid) id: string,
  ): Promise<void> {
    return this.organizations.revokeInvitation(account, id);
  }
}
