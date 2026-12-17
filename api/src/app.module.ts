import {
  Module,
  NestModule,
  MiddlewareConsumer,
  StandardSchemaSerializerInterceptor,
} from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { validate as validateEnv } from './config/env.validation';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { APP_GUARD, APP_PIPE, APP_INTERCEPTOR } from '@nestjs/core';
import { createSchemaValidationPipe } from './common/pipes/schema-validation.pipe';
import { PrismaModule } from './prisma/prisma.module';
import { LoggingMiddleware } from './common/middleware/logging.middleware';
import { RequestIdMiddleware } from './common/middleware/request-id.middleware';
import { HealthModule } from './modules/health/health.module';
import { ChatbotModule } from './modules/chatbot/chatbot.module';
import { AuthModule } from './modules/auth/auth.module';
import { QdrantModule } from './modules/qdrant/qdrant.module';
import { SavedItemsModule } from './modules/saved-items/saved-items.module';
import { RegionModule } from './modules/region/region.module';
import { PoiModule } from './modules/poi/poi.module';
import { ComuneModule } from './modules/comune/comune.module';
import { SupabaseAuthGuard } from './modules/auth/auth.guard';

@Module({
  imports: [
    // Configuration
    ConfigModule.forRoot({
      isGlobal: true,
      validate: validateEnv,
    }),

    // Database
    PrismaModule,

    // Vector search
    QdrantModule,

    // Rate limiting
    ThrottlerModule.forRoot([
      {
        ttl: 60000,
        limit: 100,
      },
    ]),

    // Feature modules
    HealthModule,
    ChatbotModule,
    AuthModule,
    SavedItemsModule,
    RegionModule,
    PoiModule,
    ComuneModule,
  ],
  providers: [
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
    {
      provide: APP_GUARD,
      useClass: SupabaseAuthGuard,
    },
    {
      provide: APP_PIPE,
      useFactory: createSchemaValidationPipe,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: StandardSchemaSerializerInterceptor,
    },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    // RequestIdMiddleware must run first: it opens the AsyncLocalStorage
    // scope that LoggingMiddleware (and every downstream logger call) reads
    // the correlation id from.
    consumer.apply(RequestIdMiddleware, LoggingMiddleware).forRoutes('*path');
  }
}
