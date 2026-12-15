/** Result of recording one webhook event in the ledger. */
export enum RecordOutcome {
  /** New event: one ledger transaction and its postings were written. */
  Recorded = 'recorded',
  /** The message was already processed (inbox hit): nothing written. */
  Duplicate = 'duplicate',
}
