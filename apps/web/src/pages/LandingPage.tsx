import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { buttonClass, type ButtonLook } from '../components/Button.tsx';
import { EventLine, eventRowClass } from '../components/EventLine.tsx';
import { ExampleShop } from '../components/ExampleShop.tsx';
import { Logo } from '../components/Logo.tsx';
import { StripChart } from '../components/StripChart.tsx';
import { demoShopUrl as shopUrl, isRegistrationOpen } from '../lib/config.ts';
import { exampleErrors, exampleVisit, exampleVisits } from '../lib/example-visits.ts';

const sourceUrl = 'https://github.com/Anant4500/BugReplay';

const wide = 'mx-auto max-w-[77.5rem] px-5 sm:px-8';
const bigButton = 'min-h-12 px-6 text-base';
const heading = 'text-3xl font-semibold tracking-tight text-balance sm:text-[2.4rem]/[1.12]';

/** Where new accounts are closed, the source code is the way to try it. */
function StartButton({ look }: { look: ButtonLook }) {
  const style = `${buttonClass(look)} ${bigButton}`;
  return isRegistrationOpen ? (
    <Link to="/register" className={style}>
      Create account
    </Link>
  ) : (
    <a href={sourceUrl} className={style}>
      Run it yourself
    </a>
  );
}

function TopBar() {
  return (
    <header className={`${wide} flex flex-wrap items-center justify-between gap-x-3 gap-y-2 py-4`}>
      <Logo className="text-xl" />
      <nav
        aria-label="Main"
        className="flex flex-wrap items-center gap-x-4 gap-y-2 text-base sm:gap-x-6"
      >
        <a href="#privacy" className="hover:underline max-sm:hidden">
          Privacy
        </a>
        <a href="#install" className="hover:underline max-sm:hidden">
          Install
        </a>
        <a href={sourceUrl} className="hover:underline max-sm:hidden">
          GitHub
        </a>
        <Link to="/login" className="hover:underline">
          Log in
        </Link>
        {isRegistrationOpen && (
          <Link to="/register" className={buttonClass('primary')}>
            Create account
          </Link>
        )}
      </nav>
    </header>
  );
}

/** The replay page with an invented visit. The parts are the real ones, so it always looks the same. */
function ExampleReplay() {
  return (
    <figure
      id="example"
      aria-label="Example of a replay"
      className="grid scroll-mt-6 overflow-hidden rounded-xl border border-line bg-panel shadow-[0_12px_32px_-12px_rgb(20_23_31/0.18)] lg:grid-cols-[minmax(0,1fr)_22rem]"
    >
      <div className="min-w-0 p-4 sm:p-6">
        <ExampleShop />
        <div aria-hidden="true" className="mt-4">
          <p className="relative h-7 text-sm font-semibold text-danger">
            <span className="absolute left-[73.8%] -translate-x-[73.8%]">TypeError at 0:31</span>
          </p>
          <div className="relative h-14">
            <StripChart {...exampleVisit} className="absolute inset-0 h-full text-bar" />
            <div className="absolute inset-0 [clip-path:inset(0_26%_0_0)]">
              <StripChart {...exampleVisit} className="h-full text-ink" />
            </div>
          </div>
          <p className="mt-1.5 flex justify-between text-[13px] text-soft tabular-nums">
            <span>0:00</span>
            <span>0:42</span>
          </p>
        </div>
      </div>
      <figcaption className="border-t border-line lg:border-t-0 lg:border-l">
        <h2 className="px-4 pt-5 pb-1 text-base font-semibold">What happened</h2>
        <ol className="pb-3">
          <li className={eventRowClass(false)}>
            <EventLine time="0:22" icon="page" title="Opened /checkout" />
          </li>
          <li className={eventRowClass(false)}>
            <EventLine
              time="0:27"
              icon="message"
              tone="warn"
              title="Price list is empty"
              note="Console warning"
            />
          </li>
          <li className={eventRowClass(false)}>
            <EventLine time="0:31" icon="click" title="Clicked “Pay now”" />
          </li>
          <li className={eventRowClass(true)}>
            <EventLine
              time="0:31"
              icon="error"
              tone="danger"
              title={
                <>
                  <span className="block font-semibold text-danger">TypeError</span> Cannot read
                  properties of undefined (reading ‘total’)
                </>
              }
              stack={'at pay (checkout.js:48:21)\nat onClick (button.js:12:5)'}
            />
          </li>
          <li className={eventRowClass(false)}>
            <EventLine
              time="0:32"
              icon="request"
              tone="danger"
              title="POST /api/orders"
              note="500 Failed, 1200 ms"
            />
          </li>
        </ol>
      </figcaption>
    </figure>
  );
}

function Split(props: { title: string; text: string; children: ReactNode; more?: ReactNode }) {
  return (
    <div className={`${wide} grid items-center gap-x-20 gap-y-9 lg:grid-cols-[1fr_1.35fr]`}>
      <div>
        <h2 className={heading}>{props.title}</h2>
        <p className="mt-4 max-w-[46ch] text-[17px] opacity-75">{props.text}</p>
        {props.more}
      </div>
      <div className="min-w-0">{props.children}</div>
    </div>
  );
}

function PrivacyPane({ title, rows }: { title: string; rows: [string, string][] }) {
  return (
    <div className="min-w-0 grow basis-64 rounded-[10px] border border-line bg-panel px-5 py-4 text-ink">
      <p className="mb-3 text-sm text-soft">{title}</p>
      <dl>
        {rows.map(([name, value]) => (
          <div key={name} className="flex justify-between gap-4 border-t border-line py-2.5">
            <dt className="text-soft">{name}</dt>
            <dd className="min-w-0 font-medium wrap-anywhere">{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

const installCode = `import { init } from 'bugreplay-sdk';

init({
  projectKey: 'pk_your_key',
  endpoint: 'https://your-server/ingest/v1/batch',
});`;

/** What visitors without an account see first. */
export function LandingPage() {
  return (
    <div className="text-[17px]">
      <TopBar />
      <main>
        <section className={`${wide} pt-12 pb-12 sm:pt-18`}>
          <h1 className="max-w-[15ch] text-[2.75rem]/none font-semibold tracking-[-0.035em] sm:text-7xl/none lg:text-[5.25rem]/none">
            Stop guessing how it broke. Watch it.
          </h1>
          <p className="mt-7 max-w-[54ch] text-xl text-soft">
            BugReplay records visits to your website. When an error happens, you see what the
            visitor did, what the console said and which request failed.
          </p>
          <div className="mt-7 flex flex-wrap gap-2.5">
            {shopUrl && (
              <a href={shopUrl} className={`${buttonClass('primary')} ${bigButton}`}>
                Break the demo shop
              </a>
            )}
            <StartButton look={shopUrl ? 'secondary' : 'primary'} />
          </div>
          {shopUrl && (
            <p className="mt-3 text-[15px] text-soft">
              Break it, and watch your own replay a few seconds later. No account needed.
            </p>
          )}
        </section>
        <div className={wide}>
          <ExampleReplay />
        </div>

        <section className={`${wide} pt-24 sm:pt-32`}>
          <div className="mb-8 flex flex-wrap items-end justify-between gap-x-20 gap-y-4">
            <h2 className={`${heading} max-w-[17ch]`}>Find the visit that went wrong</h2>
            <p className="max-w-[50ch] text-soft">
              Each strip is one visit. Tall bars mean the visitor was busy, and red means something
              broke. You see where to look before you press play.
            </p>
          </div>
          <ul className="border-b border-line">
            {exampleVisits.map(({ path, length, browser, bars, errors }) => (
              <li
                key={path + length}
                className="grid grid-cols-[1fr_auto] items-center gap-x-9 gap-y-2 border-t border-line py-4 md:grid-cols-[13rem_1fr_3rem_11rem]"
              >
                <strong className="font-semibold">
                  {path}
                  {errors.length > 0 && <span className="sr-only">, with an error</span>}
                </strong>
                <StripChart
                  bars={bars}
                  errors={errors}
                  className={`h-9 max-md:order-last max-md:col-span-2 ${errors.length > 0 ? 'text-ink' : 'text-bar'}`}
                />
                <span className="tabular-nums">{length}</span>
                <span className="text-soft max-md:hidden">{browser}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="pt-24 sm:pt-32">
          <Split
            title="One bug, one entry, one email"
            text="A bug that hits 500 visitors shows up once, with a count. You get one email when it is new, and another only if it returns after you fixed it."
          >
            <ul className="border-b border-line">
              {exampleErrors.map(({ message, place, count }, index) => (
                <li
                  key={message}
                  className="flex flex-wrap justify-between gap-x-6 border-t border-line py-4"
                >
                  <span className="min-w-0">
                    <strong className="block font-semibold wrap-anywhere">{message}</strong>
                    <span className="text-[15px] text-soft">{place}</span>
                  </span>
                  <strong
                    className={`font-semibold tabular-nums ${index === 0 ? 'text-danger' : ''}`}
                  >
                    {count} times
                  </strong>
                </li>
              ))}
            </ul>
          </Split>
        </section>

        <section id="privacy" className="mt-24 bg-band py-20 text-on-band sm:mt-32 sm:py-24">
          <Split
            title="What people type never leaves their browser"
            text="Text is replaced before anything is sent, so it never reaches our server. Mark any part of a page as private, and it is not recorded at all."
          >
            <div className="flex flex-wrap gap-4">
              <PrivacyPane
                title="The visitor types"
                rows={[
                  ['Email', 'mara@example.com'],
                  ['Card', '4242 4242 4242 4242'],
                  ['Coupon', 'SPRING'],
                ]}
              />
              <PrivacyPane
                title="BugReplay receives"
                rows={[
                  ['Email', '****'],
                  ['Card', '****'],
                  ['Coupon', '****'],
                ]}
              />
            </div>
          </Split>
        </section>

        <section id="install" className="py-24 sm:py-28">
          <Split
            title="Five lines to install"
            text="28 KB compressed. If BugReplay itself has a problem, your website does not notice."
            more={
              <div className="mt-6">
                <StartButton look="primary" />
              </div>
            }
          >
            <pre
              tabIndex={0}
              aria-label="Code to install BugReplay"
              className="overflow-x-auto rounded-[10px] border border-line bg-sunk px-6 py-5 font-mono text-[15px]/7"
            >
              {installCode}
            </pre>
          </Split>
        </section>
      </main>
      <footer className="border-t border-line">
        <div
          className={`${wide} flex flex-wrap items-center justify-between gap-x-8 gap-y-2 py-7 text-[15px] text-soft`}
        >
          <Logo className="text-base text-ink" />
          <span>Recordings are deleted after 14 days</span>
        </div>
      </footer>
    </div>
  );
}
