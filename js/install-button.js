// pixelpad-install-button: Chrome's own menu can refuse to install a second app from the same
// address (Chrome 155+ on Android); this button still works. Shows only when Chrome can install.
let ev = null, box = null;
function hide() { if (box) box.style.display = 'none'; }
function show() {
  if (box) { box.style.display = 'flex'; return; }
  box = document.createElement('div');
  box.style.cssText = 'position:fixed;right:16px;bottom:calc(16px + env(safe-area-inset-bottom,0px));z-index:2147483000;display:flex;align-items:center;border-radius:26px;background:#F7F2E7;color:#111111;box-shadow:0 4px 16px rgba(0,0,0,.35);font:600 15px system-ui,sans-serif';
  const go = document.createElement('button'); go.type = 'button'; go.textContent = 'Install app';
  go.style.cssText = 'border:0;background:none;color:inherit;font:inherit;padding:0 6px 0 18px;min-height:48px;cursor:pointer';
  const x = document.createElement('button'); x.type = 'button'; x.textContent = '✕'; x.setAttribute('aria-label', 'Hide install button');
  x.style.cssText = 'border:0;background:none;color:inherit;font:inherit;opacity:.75;padding:0 16px 0 8px;min-height:48px;cursor:pointer';
  go.onclick = () => { if (!ev) return; ev.prompt(); ev.userChoice.then(() => { ev = null; hide(); }); };
  x.onclick = () => { hide(); try { sessionStorage.setItem('pp-install-hide', '1'); } catch (e) {} };
  box.append(go, x); document.body.appendChild(box);
}
const installed = matchMedia('(display-mode: standalone)').matches;
let hidden = false;
try { hidden = Boolean(sessionStorage.getItem('pp-install-hide')); } catch (e) {}
if (!installed && !hidden) {
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); ev = e; show(); });
  window.addEventListener('appinstalled', () => { ev = null; hide(); });
}
