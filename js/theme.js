// Lyst eller mørkt. Lastes før stilene, som vanlig skript, så siden ikke blinker i feil farge når appen åpnes.
// Valget ligger i settings.theme i store.js: 'light', 'dark' eller 'auto' (følger telefonen).

(() => {
  const dark = matchMedia('(prefers-color-scheme: dark)');
  let choice = 'auto';
  try { choice = JSON.parse(localStorage.getItem('gympartner.v1'))?.settings?.theme ?? choice; } catch { /* følger telefonen */ }

  globalThis.applyTheme = (next = choice) => {
    choice = next;
    const theme = choice === 'auto' ? (dark.matches ? 'dark' : 'light') : choice;
    document.documentElement.dataset.theme = theme;
    // Øktskjermen i timeren setter sin egen farge på statuslinja.
    if (!document.body?.classList.contains('immersive')) document.querySelector('meta[name="theme-color"]').content = theme === 'dark' ? '#0C110E' : '#F6F5F2';
  };
  dark.addEventListener('change', () => applyTheme());
  applyTheme();
})();
