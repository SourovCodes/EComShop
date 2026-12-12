import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Put,
  StandardSchemaValidationPipe,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import {
  CurrentUser,
  PasswordHasher,
  Public,
  SignInService,
} from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { ThrottlerGuard } from '@nestjs/throttler';
import {
  changePasswordSchema,
  profileSchema,
  signInSchema,
  type Admin,
  type ChangePasswordData,
  type ProfileData,
  type SignInData,
} from '@ecomshop/shared';
import { AccessPolicy } from './access.policy.js';
import { AdminUsersService } from './admin-users.service.js';
import type { AdminUser } from './auth.types.js';

@Controller('auth')
export class AuthController {
  constructor(
    private readonly admins: AdminUsersService,
    private readonly hasher: PasswordHasher,
    private readonly signInService: SignInService,
  ) {}

  /**
   * Signs an admin in and sets the session cookie. The same answer and
   * timing for an unknown email and a wrong password, so neither reveals
   * which accounts exist. Rate limited per IP and per email.
   */
  @Public()
  @UseGuards(ThrottlerGuard)
  @Post('sign-in')
  @HttpCode(HttpStatus.OK)
  async signIn(
    @Body({
      schema: signInSchema,
      pipes: [new StandardSchemaValidationPipe()],
    })
    body: SignInData,
  ): Promise<Admin> {
    const admin = await this.admins.findByEmail(body.email);
    // An unknown user is checked against a dummy hash: same time either way.
    const valid = await this.hasher.verify(body.password, admin?.passwordHash);
    if (!admin || !valid) {
      throw new UnauthorizedException('Wrong email or password');
    }
    if (this.hasher.needsRehash(admin.passwordHash)) {
      await this.admins.updatePasswordHash(admin.id, body.password);
    }
    await this.signInService.signIn(admin.id, { method: 'password' });
    return this.admins.get(admin.id);
  }

  /** The signed-in user, with their role and shops; 401 without a session. */
  @Get('me')
  @Can(AccessPolicy, 'signedIn')
  me(@CurrentUser() admin: AdminUser): Admin {
    return admin;
  }

  /**
   * Changes your own name (empty for none) and, for an admin, email (409
   * when taken; 403 for a shop manager's new email). Answers with you.
   */
  @Put('profile')
  @Can(AccessPolicy, 'signedIn')
  async updateProfile(
    @CurrentUser() admin: AdminUser,
    @Body({
      schema: profileSchema,
      pipes: [new StandardSchemaValidationPipe()],
    })
    body: ProfileData,
  ): Promise<Admin> {
    const email =
      body.email === undefined || body.email === admin.email
        ? undefined
        : body.email;
    if (email !== undefined && admin.role !== 'admin') {
      throw new ForbiddenException('Only an admin can change your email');
    }
    await this.admins.setProfile(admin.id, { name: body.name, email });
    return this.admins.get(admin.id);
  }

  /**
   * Changes your own password (400 when the current one is wrong). Every
   * session of yours ends, and this browser gets a new one.
   */
  @Put('password')
  @Can(AccessPolicy, 'signedIn')
  // Limited like sign-in: a stolen session mustn't guess the password.
  @UseGuards(ThrottlerGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  async changePassword(
    @CurrentUser() admin: AdminUser,
    @Body({
      schema: changePasswordSchema,
      pipes: [new StandardSchemaValidationPipe()],
    })
    body: ChangePasswordData,
  ): Promise<void> {
    await this.admins.changePassword(
      admin.id,
      body.currentPassword,
      body.newPassword,
    );
    await this.signInService.signOutEverywhere(admin.id);
    await this.signInService.signIn(admin.id, { method: 'password' });
  }

  /** Ends this browser's session and clears the cookie. */
  @Public()
  @Post('sign-out')
  @HttpCode(HttpStatus.NO_CONTENT)
  async signOut(): Promise<void> {
    await this.signInService.signOut();
  }
}
