import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  StandardSchemaValidationPipe,
} from '@nestjs/common';
import { CurrentUser, SignInService } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import {
  adminUserCreateSchema,
  adminUserUpdateSchema,
  type Admin,
  type AdminUserCreateData,
  type AdminUserListItem,
  type AdminUserUpdateData,
} from '@ecomshop/shared';
import { AccessPolicy } from './access.policy.js';
import { AdminUsersService } from './admin-users.service.js';
import type { AdminUser } from './auth.types.js';

/** The people who can sign in to the admin. Admins only. */
@Controller('admin-users')
@Can(AccessPolicy, 'admin')
export class AdminUsersController {
  constructor(
    private readonly admins: AdminUsersService,
    private readonly signInService: SignInService,
  ) {}

  @Get()
  list(@CurrentUser() current: AdminUser): Promise<AdminUserListItem[]> {
    return this.admins.list(current.id);
  }

  /** Adds someone with a first password; 409 when the email is taken. */
  @Post()
  create(
    @Body({
      schema: adminUserCreateSchema,
      pipes: [new StandardSchemaValidationPipe()],
    })
    body: AdminUserCreateData,
  ): Promise<Admin> {
    return this.admins.create(body);
  }

  /**
   * Changes their email, role, shops and (when given) password; a new
   * password signs them out everywhere (yourself: everywhere else). A role or shop change applies on
   * their next request.
   */
  @Put(':id')
  async update(
    @CurrentUser() current: AdminUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body({
      schema: adminUserUpdateSchema,
      pipes: [new StandardSchemaValidationPipe()],
    })
    body: AdminUserUpdateData,
  ): Promise<Admin> {
    const { user, passwordChanged } = await this.admins.update(
      id,
      body,
      current.id,
    );
    if (passwordChanged) {
      await this.signInService.signOutEverywhere(id);
      // Your own: this browser stays signed in, with a new session.
      if (id === current.id) {
        await this.signInService.signIn(id, { method: 'password' });
      }
    }
    return user;
  }

  /** Deletes them and signs them out. Not yourself or the last admin. */
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(
    @CurrentUser() current: AdminUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.admins.remove(id, current.id);
    await this.signInService.signOutEverywhere(id);
  }
}
