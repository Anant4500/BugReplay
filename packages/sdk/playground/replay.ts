import { Replayer } from '@rrweb/replay';
import type { eventWithTime } from '@rrweb/types';

/** Rebuilds a recording and jumps to its end. The real player is built in M6. */
function showEnd(events: eventWithTime[]) {
  const replayer = new Replayer(events, { root: document.getElementById('player')! });
  // Just past the end, because an event exactly at the given time is not applied yet.
  replayer.pause(replayer.getMetaData().totalTime + 1);
}
Object.assign(window, { showEnd });
