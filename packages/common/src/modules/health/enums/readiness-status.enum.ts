/** Overall /readyz result: ok only when every registered dependency is up. */
export enum ReadinessStatus {
  Ok = 'ok',
  Unavailable = 'unavailable',
}
