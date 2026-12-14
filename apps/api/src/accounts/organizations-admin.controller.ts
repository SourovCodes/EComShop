import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Put,
  Query,
  StandardSchemaValidationPipe,
} from '@nestjs/common';
import { Can } from '@nestjs/authorization';
import {
  organizationListQuerySchema,
  organizationStatusSchema,
  type OrganizationDetail,
  type OrganizationListQueryData,
  type OrganizationPage,
  type OrganizationStatusData,
} from '@ecomshop/shared';
import { AccessPolicy, shopParam } from '../auth/access.policy.js';
import { OrganizationsService } from './organizations.service.js';

const pipes = [new StandardSchemaValidationPipe()];

/**
 * A shop's organizations in the admin: for admins and the shop's
 * managers, to look at and to approve, reject or suspend.
 */
@Controller('shops/:shopId/organizations')
export class OrganizationsAdminController {
  constructor(private readonly organizations: OrganizationsService) {}

  @Get()
  @Can(AccessPolicy, 'shop', shopParam('shopId'))
  list(
    @Param('shopId', ParseUUIDPipe) shopId: string,
    @Query({ schema: organizationListQuerySchema, pipes })
    query: OrganizationListQueryData,
  ): Promise<OrganizationPage> {
    return this.organizations.list(shopId, query);
  }

  @Get(':id')
  @Can(AccessPolicy, 'shop', shopParam('shopId'))
  detail(
    @Param('shopId', ParseUUIDPipe) shopId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<OrganizationDetail> {
    return this.organizations.detail(shopId, id);
  }

  @Put(':id/status')
  @Can(AccessPolicy, 'shop', shopParam('shopId'))
  setStatus(
    @Param('shopId', ParseUUIDPipe) shopId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body({ schema: organizationStatusSchema, pipes })
    body: OrganizationStatusData,
  ): Promise<OrganizationDetail> {
    return this.organizations.setStatus(shopId, id, body.status);
  }
}
