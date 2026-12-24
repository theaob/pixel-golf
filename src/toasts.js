// Short messages at the top of the screen. They queue up, so several awards in
// a row each get their moment. Messages that share a `key` are merged instead:
// a new one takes the place of the one showing or waiting, so tapping locked
// things over and over never builds up a backlog.
const GAP = 150; // ms between two messages

// `show(html, isUpdate)` puts a message on screen, `hide()` takes it away.
export function createToasts({ show, hide }) {
  let current = null; // the message on screen
  let timer = null; // set while a message is showing, and in the gap after it
  const queue = [];

  function next() {
    timer = null;
    const t = queue.shift();
    if (t) present(t, false);
  }

  function present(t, isUpdate) {
    clearTimeout(timer);
    current = t;
    show(t.html, isUpdate);
    timer = setTimeout(() => {
      current = null;
      hide();
      timer = setTimeout(next, GAP);
    }, t.ms);
  }

  // Without a key, only an identical message is merged.
  return function toast(html, ms = 2200, key = html) {
    const t = { html, ms, key };
    if (current?.key === key) {
      present(t, true);
      return;
    }
    const waiting = queue.findIndex((q) => q.key === key);
    if (waiting >= 0) queue[waiting] = t;
    else if (timer) queue.push(t);
    else present(t, false);
  };
}
