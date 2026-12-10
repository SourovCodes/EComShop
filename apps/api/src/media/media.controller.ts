import { Controller, Get, NotFoundException, Req, Res } from '@nestjs/common';
import { Public } from '@nestjs/authentication';
import { LocalDisk, serveFile, StorageDisk } from '@nestjs/storage';
import type { Request, Response } from 'express';

/**
 * Serves uploaded files in development, where they sit in a local folder.
 * In production R2 serves them on its own domain, and this answers 404.
 */
@Public()
@Controller('media')
export class MediaController {
  constructor(private readonly disk: StorageDisk) {}

  @Get('*key')
  get(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    if (!(this.disk instanceof LocalDisk)) throw new NotFoundException();
    const key = [req.params.key].flat().join('/');
    return serveFile(this.disk, key, {
      req,
      res,
      cacheControl: 'public, max-age=31536000, immutable',
    });
  }
}
