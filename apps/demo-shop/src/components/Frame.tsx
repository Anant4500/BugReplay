import { useId, useState, type FormEvent, type ReactNode } from 'react';
import { subscribe } from '../bugs/newsletter.ts';
import { answer, dismissBug, reportBug, useVisit, watchReplay } from '../recording.ts';
import { config } from '../config.ts';
import { readCart } from '../shop.ts';

/** Asks before anything is recorded. The shop can be used without an answer. */
function ConsentPanel() {
  return (
    <section className="panel" aria-labelledby="consent">
      <div>
        <h2 id="consent">May we record this visit?</h2>
        <p>
          Then you can watch your own replay when something breaks. Everything you type stays
          hidden, and the recording is deleted after 14 days.
        </p>
      </div>
      <div className="panel-buttons">
        <button type="button" className="button" onClick={() => answer(true)}>
          Yes, record my visit
        </button>
        <button type="button" className="button quiet" onClick={() => answer(false)}>
          No thanks
        </button>
      </div>
    </section>
  );
}

function BugPanel({ isRecorded }: { isRecorded: boolean }) {
  const [state, setState] = useState<'ready' | 'sending' | 'failed'>('ready');

  async function watch() {
    setState('sending');
    if (!(await watchReplay())) setState('failed');
  }

  return (
    <section className="panel bug" aria-labelledby="bug">
      <div role="status">
        <h2 id="bug">You found a bug</h2>
        <p>
          {state === 'failed'
            ? 'Your replay could not be sent. BugReplay may be switched off right now.'
            : isRecorded
              ? 'Watch what the developer of this shop would see: your visit, two seconds before it broke.'
              : 'This visit is not recorded, so there is no replay. Allow it and break something again.'}
        </p>
      </div>
      <div className="panel-buttons">
        {isRecorded ? (
          <button
            type="button"
            className="button"
            disabled={state === 'sending'}
            onClick={() => void watch()}
          >
            {state === 'sending' ? 'Sending…' : 'Watch your replay'}
          </button>
        ) : (
          <button type="button" className="button" onClick={() => answer(true)}>
            Record my visit
          </button>
        )}
        <button type="button" className="button quiet" onClick={dismissBug}>
          Keep shopping
        </button>
      </div>
    </section>
  );
}

function Newsletter() {
  const id = useId();
  const [state, setState] = useState<'ready' | 'sending' | 'failed'>('ready');

  async function submit(event: FormEvent) {
    event.preventDefault();
    setState('sending');
    const isDone = await subscribe().catch(() => false);
    if (isDone) return;
    setState('failed');
    reportBug();
  }

  return (
    <form className="newsletter" onSubmit={(event) => void submit(event)}>
      <label htmlFor={id}>Get our letters about the sea</label>
      <div className="row">
        <input id={id} type="email" placeholder="you@example.com" autoComplete="off" />
        <button type="submit" className="button quiet" disabled={state === 'sending'}>
          Subscribe
        </button>
      </div>
      {state === 'failed' && (
        <p role="alert" className="problem">
          Something went wrong. Please try again later.
        </p>
      )}
    </form>
  );
}

/** The parts that every page shares. */
export function Frame({ children }: { children: ReactNode }) {
  const { mayRecord, bugAt } = useVisit();
  const [count] = useState(() => readCart().length);
  return (
    <>
      <aside className="notice" aria-label="About this shop">
        This shop is invented and broken on purpose. Try to buy shoes in size 45, use the coupon
        SUMMER20, or subscribe to the letters.
      </aside>
      <header className="top">
        <a href="/" className="brand">
          Harbour Shoes
        </a>
        <a href="/checkout/">Cart ({count})</a>
      </header>
      <main>{children}</main>
      <footer className="bottom">
        <Newsletter />
        <p>
          Nothing can be bought here, and nothing is ever charged.{' '}
          <a href={config.dashboardUrl}>What is BugReplay?</a>
        </p>
      </footer>
      {bugAt ? (
        <BugPanel key={bugAt} isRecorded={mayRecord === true} />
      ) : (
        mayRecord === null && <ConsentPanel />
      )}
    </>
  );
}
