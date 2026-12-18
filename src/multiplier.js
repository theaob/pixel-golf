// Coin multiplier slider: after a hole (and after the daily hole) a needle
// sweeps back and forth over an X2 | X3 | X2 bar. One tap stops it, locks the
// multiplier and plays a rewarded ad; the ad pays the hole's coins again
// (X2) or twice again (X3). It's a fair timing game: the needle moves at a
// steady speed and never avoids the X3 zone.

export const MULTI = {
  x3Width: 0.16, // share of the bar taken by the middle X3 zone
  sweepMs: 800, // one pass from one end of the bar to the other
};

// Needle position 0..1 at `ms` since the slider started (ping-pong).
export function needleAt(ms, sweepMs = MULTI.sweepMs) {
  const phase = (((ms / sweepMs) % 2) + 2) % 2;
  return phase <= 1 ? phase : 2 - phase;
}

// Multiplier under the needle at position `pos` (0..1).
export function multiplierAt(pos, x3Width = MULTI.x3Width) {
  return Math.abs(pos - 0.5) <= x3Width / 2 ? 3 : 2;
}

// Coins the ad adds on top of what the hole already paid.
export const bonusFor = (coins, mult) => coins * (mult - 1);

// Drives one slider in the DOM. `root` holds the bar (with `.multi-needle`)
// and the claim button. `label(mult, bonus)` renders the button text.
// `claim(mult, bonus)` runs on tap (watches the ad) and resolves true when
// the reward was paid; on false the needle starts moving again.
export function createMultiSlider(root, button, { label, claim, now = () => performance.now() }) {
  const needle = root.querySelector('.multi-needle');
  let coins = 0;
  let t0 = 0;
  let pos = 0;
  let raf = 0;
  let busy = false;

  const render = () => {
    const m = multiplierAt(pos);
    needle.style.left = `${(pos * 100).toFixed(2)}%`;
    root.classList.toggle('on-x3', m === 3);
    button.innerHTML = label(m, bonusFor(coins, m));
  };
  const tick = () => {
    pos = needleAt(now() - t0);
    render();
    raf = requestAnimationFrame(tick);
  };
  const stopLoop = () => {
    cancelAnimationFrame(raf);
    raf = 0;
  };
  const run = () => {
    // Resume from where the needle stopped, heading right.
    t0 = now() - pos * MULTI.sweepMs;
    root.classList.remove('locked');
    stopLoop();
    tick();
  };

  button.addEventListener('click', async (e) => {
    e.stopPropagation();
    if (busy || !coins || !raf) return;
    busy = true;
    stopLoop();
    const m = multiplierAt(pos);
    render();
    root.classList.add('locked');
    button.disabled = true;
    let ok = false;
    try {
      ok = await claim(m, bonusFor(coins, m));
    } finally {
      busy = false;
      button.disabled = false;
    }
    if (ok) api.hide();
    else if (coins) run();
  });

  const api = {
    show(n) {
      coins = n;
      pos = 0;
      root.classList.remove('hidden');
      run();
    },
    hide() {
      coins = 0;
      stopLoop();
      root.classList.add('hidden');
      root.classList.remove('locked', 'on-x3');
    },
    get multiplier() {
      return multiplierAt(pos);
    },
  };
  return api;
}
