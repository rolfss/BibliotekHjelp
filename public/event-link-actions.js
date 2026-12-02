// The HTTPS link always follows the browser's ordinary navigation. Some mobile
// viewers may keep the current page open when asked to visit another domain.
(() => {
  let hintTimer;
  function cancelHint() {
    clearTimeout(hintTimer);
  }
  window.addEventListener('pagehide', cancelHint);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) cancelHint();
  });

  // Native <details> and the address field also work with JavaScript turned off.
  document.addEventListener('toggle', event => {
    const details = event.target;
    if (!details.matches?.('[data-listing-fallback]') || !details.open) return;
    const button = details.querySelector('[data-copy-listing]');
    if (button) button.hidden = false;
  }, true);

  function showAddressIfStillHere(link) {
    cancelHint();
    const fallback = link.closest('[data-listing-actions]')?.querySelector('[data-listing-fallback]');
    if (!fallback) return;
    hintTimer = setTimeout(() => {
      if (document.hidden || !link.isConnected || fallback.open) return;
      fallback.open = true;
      const status = fallback.querySelector('[data-copy-status]');
      if (status) status.textContent = 'Hvis Alt skjer ikke åpnet seg, kan du kopiere adressen og åpne den i nettleseren.';
    }, 1200);
  }

  async function copyAddress(button) {
    const details = button.closest('[data-listing-fallback]');
    const field = details?.querySelector('[data-listing-url]');
    const status = details?.querySelector('[data-copy-status]');
    if (!field || !status) return;
    let copied = false;
    if (navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(field.value);
        copied = true;
      } catch { /* Embedded browsers may deny clipboard access. */ }
    }
    if (!copied) {
      field.focus();
      field.select();
      field.setSelectionRange(0, field.value.length);
      try { copied = document.execCommand('copy'); } catch { /* Keep the address selected. */ }
    }
    status.textContent = copied
      ? 'Adressen er kopiert. Lim den inn i adressefeltet i nettleseren.'
      : 'Hold inne den markerte adressen og velg Kopier. Lim den deretter inn i nettleseren.';
  }

  document.addEventListener('click', event => {
    const target = event.target;
    const copy = target.closest?.('[data-copy-listing]');
    if (copy) {
      copyAddress(copy);
      return;
    }
    const link = target.closest?.('a[data-listing-open]');
    if (link && event.button === 0 && !event.ctrlKey && !event.shiftKey && !event.metaKey && !event.altKey) {
      showAddressIfStillHere(link);
    }
  });
})();
