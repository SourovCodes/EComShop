import { Module } from '@nestjs/common';
import { SecretBox } from './secret-box.js';
import { WooCommerceClient } from './woocommerce.client.js';
import { WordPressConnectionsService } from './wordpress-connections.service.js';
import { WordPressController } from './wordpress.controller.js';

/**
 * The shops' WordPress (WooCommerce) sites, which get our products and
 * categories until our own storefront replaces them. For now: connecting
 * a shop and testing the connection.
 */
@Module({
  controllers: [WordPressController],
  providers: [SecretBox, WooCommerceClient, WordPressConnectionsService],
})
export class WordPressModule {}
