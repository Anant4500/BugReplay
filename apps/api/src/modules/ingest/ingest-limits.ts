/** One open tab sends about 12 batches a minute, so a whole office can share an address. */
export const defaultIngestLimits = {
  perAddressPerMinute: 600,
  perProjectPerMinute: 3000,
  /**
   * Reading JSON blocks the server, and a small compressed body can hold a lot of it. So the work is
   * limited too, not only the traffic.
   */
  unzippedBytesPerProjectPerMinute: 200 * 1024 * 1024,
  /** Counted as the data arrives, which is normally compressed. */
  bytesPerProjectPerDay: 500 * 1024 * 1024,
};

export type IngestLimits = typeof defaultIngestLimits;
