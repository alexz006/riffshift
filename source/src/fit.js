// Early script: set rem from the window's smaller side
const fitMenu = () => { document.documentElement.style.fontSize = Math.max(Math.min(11, (innerHeight - 24) / 28), Math.min(innerHeight / 46, innerWidth / 72, 22)) + 'px'; };
fitMenu(); addEventListener('resize', fitMenu);
// the browser's offer to install comes early: keep it for the Install button
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); self.installAsk = e; self.onInstallAsk?.(); });
addEventListener('appinstalled', () => { self.installAsk = null; self.onInstallAsk?.(true); });
