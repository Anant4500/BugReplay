export type ConsoleLevel = 'debug' | 'log' | 'info' | 'warn' | 'error';

export interface InitOptions {
  /** The project's public key, from the dashboard. */
  projectKey: string;
  /** Where to send recordings, such as https://api.example.com/ingest/v1/batch */
  endpoint: string;
  /** Hide everything typed into fields. Default: true. Passwords are hidden even when false. */
  maskAllInputs?: boolean;
  /** Areas that are never recorded, in addition to [data-private]. */
  blockSelector?: string;
  /** Console messages to record. Default: warnings and errors. */
  consoleLevels?: ConsoleLevel[];
}

export interface ResolvedOptions {
  projectKey: string;
  endpoint: string;
  maskAllInputs: boolean;
  blockSelector: string;
  consoleLevels: ConsoleLevel[];
}

const PRIVATE_SELECTOR = '[data-private]';

/** Throws when an option is wrong. Recording without a working privacy rule would be worse. */
export function resolveOptions(options: InitOptions): ResolvedOptions {
  const { projectKey, endpoint, blockSelector } = options;
  if (!/^pk_[\w-]+$/.test(projectKey)) throw new Error('projectKey must start with "pk_"');
  const protocol = URL.parse(endpoint)?.protocol;
  if (protocol !== 'https:' && protocol !== 'http:') {
    throw new Error('endpoint must be a full http or https address');
  }
  if (blockSelector) {
    try {
      document.createElement('div').matches(blockSelector);
    } catch {
      throw new Error(`blockSelector is not a valid CSS selector: ${blockSelector}`);
    }
  }
  return {
    projectKey,
    endpoint,
    maskAllInputs: options.maskAllInputs !== false,
    blockSelector: blockSelector ? `${PRIVATE_SELECTOR}, ${blockSelector}` : PRIVATE_SELECTOR,
    consoleLevels: options.consoleLevels ?? ['warn', 'error'],
  };
}
