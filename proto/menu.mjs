const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function initMenu({ onStart, onResume, onRestart, onToggleMute, getBuildList, isMuted }) {
  const title = document.querySelector('#title-screen');
  const pause = document.querySelector('#pause-menu');
  const help = document.querySelector('#help-overlay');
  const overlays = [title, pause, help];
  const build = document.querySelector('#pause-build');
  const muteLabel = document.querySelector('#menu-mute-label');
  let active = null;
  let helpOrigin = null;
  let returnFocus = null;
  let helpFocus = null;
  let running = false;

  function focusFirst(overlay) {
    overlay.querySelector(FOCUSABLE)?.focus();
  }

  function switchTo(overlay) {
    overlays.forEach(element => {
      const visible = element === overlay;
      element.classList.toggle('visible', visible);
      element.setAttribute('aria-hidden', String(!visible));
      element.inert = !visible;
    });
    active = overlay;
    if (overlay) focusFirst(overlay);
  }

  function restoreFocus(element) {
    if (element?.isConnected && !element.closest('[aria-hidden="true"]')) element.focus();
  }

  function updateMuteLabel() {
    muteLabel.textContent = isMuted() ? 'UNMUTE' : 'MUTE';
  }

  function updateBuild() {
    const items = getBuildList();
    build.replaceChildren();
    if (!items.length) {
      const empty = document.createElement('li');
      empty.textContent = 'No items collected yet';
      build.append(empty);
      return;
    }
    items.forEach(name => {
      const item = document.createElement('li');
      item.textContent = name;
      build.append(item);
    });
  }

  function showTitle() {
    running = false;
    helpOrigin = null;
    returnFocus = document.activeElement;
    switchTo(title);
  }

  function showPause() {
    if (!running || active) return;
    returnFocus = document.activeElement;
    updateBuild();
    updateMuteLabel();
    switchTo(pause);
  }

  function hidePause() {
    if (active !== pause) return;
    switchTo(null);
    restoreFocus(returnFocus);
  }

  function start() {
    if (active !== title) return;
    onStart();
    running = true;
    switchTo(null);
    restoreFocus(returnFocus);
  }

  function resume() {
    if (active !== pause) return;
    onResume();
    hidePause();
  }

  function openHelp() {
    helpOrigin = active;
    helpFocus = document.activeElement;
    switchTo(help);
  }

  function closeHelp() {
    if (active !== help) return;
    switchTo(helpOrigin);
    restoreFocus(helpFocus);
    helpOrigin = null;
    helpFocus = null;
  }

  function toggleSound() {
    onToggleMute();
    updateMuteLabel();
  }

  document.querySelector('#menu-start').addEventListener('click', start);
  document.querySelector('#menu-title-help').addEventListener('click', openHelp);
  document.querySelector('#menu-resume').addEventListener('click', resume);
  document.querySelector('#menu-restart').addEventListener('click', () => onRestart());
  document.querySelector('#menu-mute').addEventListener('click', toggleSound);
  document.querySelector('#menu-pause-help').addEventListener('click', openHelp);
  document.querySelector('#menu-help-back').addEventListener('click', closeHelp);

  window.addEventListener('keydown', event => {
    const key = event.key.toLowerCase();
    if (key === 'tab' && active) {
      const choices = [...active.querySelectorAll(FOCUSABLE)];
      if (!choices.length) { event.preventDefault(); return; }
      const first = choices[0];
      const last = choices[choices.length - 1];
      if (!active.contains(document.activeElement)) { event.preventDefault(); first.focus(); }
      else if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      event.stopImmediatePropagation();
      return;
    }
    if (active) {
      // The game also listens on window: no movement, fire or double mute behind dialogs.
      event.stopImmediatePropagation();
      if (key === ' ' || key === 'escape' || key === 'r' || key === 'm' || key === 'enter') event.preventDefault();
      if (event.repeat) return;
      if (active === help) { if (key === 'escape') closeHelp(); return; }
      if (active === title) {
        if (key === 'enter' && !(event.target instanceof HTMLButtonElement && event.target.id !== 'menu-start')) start();
        return;
      }
      if (key === 'escape') resume();
      else if (key === 'r') onRestart();
      else if (key === 'm') toggleSound();
      return;
    }
    if (key === 'escape' && running) {
      event.preventDefault();
      event.stopImmediatePropagation();
      showPause();
    }
  }, true);

  switchTo(null);
  return {
    showTitle,
    showPause,
    hidePause,
    isOpen: () => active !== null,
    setRunning(value) {
      running = Boolean(value);
      if (!running && (active === pause || (active === help && helpOrigin === pause))) {
        helpOrigin = null;
        switchTo(null);
      }
    },
  };
}
