/**
 * Runs mod code away from the game page:
 *  - an iframe with sandbox="allow-scripts" gets an opaque origin, so there is no access to the page,
 *    localStorage, cookies, IndexedDB or the auth BroadcastChannel (this is where the account lives);
 *  - its Content Security Policy forbids every network request;
 *  - the code itself runs in a worker, so a stuck mod cannot freeze the game and can be killed.
 */
import { WORKER_SOURCE } from './workerRuntime';

const CSP = "default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' blob:; worker-src blob:";

const FRAME = `<!doctype html><meta http-equiv="Content-Security-Policy" content="${CSP}"><script>
addEventListener('message', function boot(e) {
  if (e.source !== parent || !e.ports[0]) return;
  removeEventListener('message', boot);
  var url = URL.createObjectURL(new Blob([e.data], { type: 'text/javascript' }));
  var worker = new Worker(url);
  worker.postMessage(null, [e.ports[0]]);
});
</script>`;

export interface Sandbox {
  port: MessagePort;
  destroy: () => void;
}

export function createSandbox(): Sandbox {
  const frame = document.createElement('iframe');
  frame.setAttribute('sandbox', 'allow-scripts');
  frame.setAttribute('aria-hidden', 'true');
  frame.tabIndex = -1;
  frame.style.display = 'none';
  const channel = new MessageChannel();
  // Only the first load is ours: never hand a port to anything the frame might load later
  frame.addEventListener('load', () => frame.contentWindow?.postMessage(WORKER_SOURCE, '*', [channel.port2]), { once: true });
  frame.srcdoc = FRAME;
  document.body.appendChild(frame);
  return {
    port: channel.port1,
    destroy: () => {
      channel.port1.close();
      frame.remove();
    }
  };
}
