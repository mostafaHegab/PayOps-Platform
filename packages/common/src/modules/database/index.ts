export * from './database.module';
// Re-exported so services register repositories with the same @nestjs/typeorm instance that
// opened the connection. Importing @nestjs/typeorm directly in a service can load a second
// copy (pnpm installs one per set of optional peers), and Nest then can't find the
// DataSource ("can't resolve dependencies of the XRepository").
export { InjectRepository, TypeOrmModule, getRepositoryToken } from '@nestjs/typeorm';
