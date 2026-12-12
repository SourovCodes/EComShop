import { Controller, Get, NotFoundException, Req, Res } from '@nestjs/common';
import { Public } from '@nestjs/authentication';
import { serveFile, StorageDisk } from '@nestjs/storage';
import type { Request, Response } from 'express';

/**
 * Serves uploaded files (product and category images) from the folder they
 * are stored in. Keys are unique per upload, so a file never changes and
 * browsers and Cloudflare may keep it for a year.
 */
@Public()
@Controller('media')
export class MediaController {
  constructor(private readonly disk: StorageDisk) {}

  @Get('*key')
  get(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    // For the 404s: a file missing now may come later (while files are
    // copied over), so Cloudflare mustn't keep the 404. A file found
    // replaces this with its own year-long caching.
    res.setHeader('Cache-Control', 'no-store');
    const key = [req.params.key].flat().join('/');
    // Only uploads: the folder also holds the disk's own files (.nest-storage).
    if (key.split('/').some((part) => part.startsWith('.'))) {
      throw new NotFoundException();
    }
    return serveFile(this.disk, key, {
      req,
      res,
      // Shown in the browser, not downloaded (serveFile still sends
      // anything that could run script as an attachment).
      disposition: 'inline',
      cacheControl: 'public, max-age=31536000, immutable',
    });
  }
}
