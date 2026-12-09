import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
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
import { ThrottlerGuard } from '@nestjs/throttler';
import { signInSchema, type Admin, type SignInData } from '@ecomshop/shared';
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
    return { id: admin.id, email: admin.email };
  }

  /** The signed-in admin; 401 without a session. */
  @Get('me')
  me(@CurrentUser() admin: AdminUser): Admin {
    return { id: admin.id, email: admin.email };
  }

  /** Ends this browser's session and clears the cookie. */
  @Public()
  @Post('sign-out')
  @HttpCode(HttpStatus.NO_CONTENT)
  async signOut(): Promise<void> {
    await this.signInService.signOut();
  }
}
