import { Module } from '@nestjs/common';
import { AuthenticationModule } from '@nestjs/authentication';
import { AuthorizationModule } from '@nestjs/authorization';
import { AccessPolicy } from './access.policy.js';
import { minutes, ThrottlerModule } from '@nestjs/throttler';
import { AdminUsersController } from './admin-users.controller.js';
import { AdminUsersService } from './admin-users.service.js';
import { AuthController } from './auth.controller.js';
import { clientIp, signInAccountKey } from './rate-limit.js';
import { DrizzleSessionStore } from './drizzle-session.store.js';
import { SessionAuth } from './session-auth.provider.js';
import './auth.types.js';

@Module({
  imports: [
    // Every route needs a signed-in admin unless marked @Public().
    // Sessions: 7 days at most, ended after 1 day without activity, in an
    // HttpOnly, Secure, SameSite=Lax `__Host-sid` cookie.
    AuthenticationModule.forRoot({
      session: { absoluteTtl: '7d', idleTtl: '1d' },
    }),
    // After authentication: every route says who may use it (AccessPolicy:
    // admins, anyone signed in, or a shop's managers); one that doesn't is
    // denied. Global, so every module's controllers can use it.
    AuthorizationModule.forRoot({ policies: [AccessPolicy] }),
    // Only routes with @UseGuards(ThrottlerGuard) are limited: sign-in.
    ThrottlerModule.forRoot([
      {
        name: 'ip',
        ttl: minutes(1),
        limit: 10,
        getTracker: (request) => clientIp(request),
      },
      {
        // Per account and address: slows guessing one password, but someone
        // elsewhere can't lock the admin out by failing on purpose.
        name: 'email',
        ttl: minutes(15),
        limit: 10,
        getTracker: (request) => signInAccountKey(request),
      },
    ]),
  ],
  controllers: [AuthController, AdminUsersController],
  providers: [AdminUsersService, DrizzleSessionStore, SessionAuth],
  exports: [AdminUsersService],
})
export class AuthModule {}
