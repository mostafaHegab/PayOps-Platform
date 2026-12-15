import { type DynamicModule, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';

/** Fail fast if Postgres doesn't accept the connection (CLAUDE.md: every outbound call has a timeout). */
const CONNECT_TIMEOUT_MS = 5_000;

/**
 * TypeORM connection to the service's own Postgres database, configured from the
 * POSTGRES_* settings (see `PostgresEnvironmentVariables`). Needs ConfigModule registered
 * globally.
 *
 * Entities live in the feature module that owns them (`modules/<name>/entities/`). Each
 * feature module registers its own with `TypeOrmModule.forFeature([...])`, and
 * autoLoadEntities adds every registered entity to this connection, so there's no central
 * entity list to keep in sync.
 *
 * synchronize is always false: the schema changes only through migrations. TypeORM's
 * auto-sync would alter tables at startup and can drop columns (and their data).
 * Migrations are run by the CLI, never at app startup (migrationsRun: false), so several
 * replicas starting at once can't race each other.
 */
@Module({})
export class DatabaseModule {
  /**
   * Opens the connection; register once in the AppModule.
   * @returns A module that provides the DataSource for `TypeOrmModule.forFeature`.
   */
  static forRoot(): DynamicModule {
    return {
      module: DatabaseModule,
      imports: [
        TypeOrmModule.forRootAsync({
          inject: [ConfigService],
          useFactory: (config: ConfigService) => ({
            type: 'postgres' as const,
            host: config.getOrThrow<string>('POSTGRES_HOST'),
            port: config.getOrThrow<number>('POSTGRES_PORT'),
            username: config.getOrThrow<string>('POSTGRES_USER'),
            password: config.getOrThrow<string>('POSTGRES_PASSWORD'),
            database: config.getOrThrow<string>('POSTGRES_DB'),
            autoLoadEntities: true,
            synchronize: false,
            migrationsRun: false,
            // Passed to node-postgres: give up on a connection attempt after this long.
            connectTimeoutMS: CONNECT_TIMEOUT_MS,
            // SQL in the logs only where it's useful and harmless (local, development).
            logging: ['local', 'development'].includes(config.getOrThrow<string>('APP_ENV'))
              ? ['query', 'error']
              : ['error'],
          }),
        }),
      ],
    };
  }
}
