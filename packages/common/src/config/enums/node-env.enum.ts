/**
 * Runtime mode for Node libraries (Express, etc.), which only optimise and hide error
 * details when NODE_ENV === 'production'. Kept separate from AppEnv so staging and
 * pre-production behave exactly like production. 'test' is what Jest sets.
 */
export enum NodeEnv {
  Development = 'development',
  Test = 'test',
  Production = 'production',
}
