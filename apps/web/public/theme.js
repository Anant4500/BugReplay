// Runs before the page is drawn, so that it does not flash in the wrong colours. See src/lib/theme.ts.
try {
  const theme = localStorage.getItem('bugreplay-theme');
  if (theme) document.documentElement.dataset.theme = theme;
} catch {
  // Storage can be blocked. Then the computer's setting is used.
}
