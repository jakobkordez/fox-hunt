// `await breathe()` lets the browser get at what has come in while the page was busy: only then does it say that the graphics card is
// through with something, or draw the page. (Not a timer: those of a page that is out of sight go off once a second.)
export const breathe = () => new Promise(done => {
  const { port1, port2 } = new MessageChannel();
  port1.onmessage = () => { port1.close(); done(); };
  port2.postMessage(0);
});
