import { Module, StandardSchemaSerializerInterceptor } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { validate as validateEnv } from './config/env.validation';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { APP_GUARD, APP_PIPE, APP_INTERCEPTOR } from '@nestjs/core';
import { createSchemaValidationPipe } from './common/pipes/schema-validation.pipe';
import { PrismaModule } from './prisma/prisma.module';
import { LoggerModule } from 'nestjs-pino';
import { DEVELOPMENT_NODE_ENV, type BaseEnv } from './config/env.base';
import { buildLoggerParams } from './config/logger.config';
import { HealthModule } from './modules/health/health.module';
import { ChatbotModule } from './modules/chatbot/chatbot.module';
import { QdrantModule } from './modules/qdrant/qdrant.module';
import { SavedItemsModule } from './modules/saved-items/saved-items.module';
import { RegionModule } from './modules/region/region.module';
import { PoiModule } from './modules/poi/poi.module';
import { ComuneModule } from './modules/comune/comune.module';
import { AUTH_GUARDS, AUTH_MODULES } from './app.auth';

@Module({
  imports: [
    // Configuration
    ConfigModule.forRoot({
      isGlobal: true,
      validate: validateEnv,
    }),
    LoggerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<BaseEnv, true>) =>
        buildLoggerParams({
          level: config.get('LOG_LEVEL', { infer: true }),
          pretty: config.get('NODE_ENV', { infer: true }) === DEVELOPMENT_NODE_ENV,
        }),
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
    ...AUTH_MODULES,
    SavedItemsModule,
    RegionModule,
    PoiModule,
    ComuneModule,
  ],
  providers: [
    // The rate limiter runs before authentication so that requests with bad credentials are
    // counted too and a caller cannot guess tokens at full speed.
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
    ...AUTH_GUARDS,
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
export class AppModule {}
