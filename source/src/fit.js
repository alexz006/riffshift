// Early script: set rem from the window's smaller side
const fitMenu = () => { document.documentElement.style.fontSize = Math.max(Math.min(11, (innerHeight - 24) / 28), Math.min(innerHeight / 46, innerWidth / 72, 22)) + 'px'; };
fitMenu(); addEventListener('resize', fitMenu);
// the browser's offer to install comes early: keep it for the Install button
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); self.installAsk = e; self.onInstallAsk?.(); });
addEventListener('appinstalled', () => { self.installAsk = null; self.onInstallAsk?.(true); });
// Opening the standalone HTML from disk has no web origin for an app manifest.
if (location.protocol !== 'file:') {
  const link = document.createElement('link');
  link.rel = 'manifest';
  link.href = 'manifest.json';
  document.head.appendChild(link);
}
