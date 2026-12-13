/** Where a dead-lettered message stands (failed_messages.status). */
export enum FailedMessageStatus {
  /** Waiting for operations staff. */
  Pending = 'pending',
  /** Sent back to its queue for another attempt (POST /dead-letters/:id/requeue). */
  Requeued = 'requeued',
}
