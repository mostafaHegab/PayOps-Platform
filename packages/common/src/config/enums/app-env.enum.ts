/** Which deployment this is. Drives our own config (URLs, feature flags, log levels). */
export enum AppEnv {
  Local = 'local',
  Development = 'development',
  Staging = 'staging',
  PreProduction = 'pre-production',
  Production = 'production',
}
