/** Result of one readiness check (Postgres, Redis, RabbitMQ). */
export enum DependencyStatus {
  Up = 'up',
  Down = 'down',
}
