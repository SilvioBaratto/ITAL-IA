import { Injectable, NestMiddleware, Logger } from '@nestjs/common';
import { Request, Response, NextFunction } from 'express';

@Injectable()
export class LoggingMiddleware implements NestMiddleware {
  private readonly logger = new Logger('HTTP');

  use(req: Request, res: Response, next: NextFunction): void {
    const startTime = Date.now();
    // req.path (unlike originalUrl) excludes the query string — logging it
    // verbatim would write coordinates, search terms and other user input
    // straight into logs (e.g. /comuni/nearest?latitude=...&longitude=...).
    const { method, path } = req;

    res.on('finish', () => {
      const duration = Date.now() - startTime;
      const { statusCode } = res;

      this.logger.log(`${method} ${path} ${statusCode} - ${duration}ms`);
    });

    next();
  }
}
