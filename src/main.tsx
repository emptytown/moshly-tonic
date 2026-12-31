import { render } from 'preact';
import './styles/app.css';
import './styles/skin.css';
import './styles/legacy.css';
import { applySkin } from './lib/skin';
import { locale, t } from './lib/lang';
import { App } from './ui/App';
import { signInNeeded, signInWithToken } from './state/plan';
import { createMoshlyShell } from './lib/moshlyShell';

const SIGN_IN_URL = 'https://moshly.io/app?app=tonic';
const REAUTH_AT_KEY = 'tonic.reauth-at';

/** Plain page with a way back to Moshly: a used or expired link, or a sign-in that keeps failing. */
function showSignIn(message: string) {
  const shell = createMoshlyShell({ app: 'tonic' });
  const box = document.createElement('div');
  box.setAttribute('role', 'alert');
  box.className = 'signin-needed';
  const p = document.createElement('p');
  p.textContent = message;
  const a = document.createElement('a');
  a.href = SIGN_IN_URL;
  a.textContent = t('Sign in with Moshly');
  a.addEventListener('click', (e) => { e.preventDefault(); shell.reauth(SIGN_IN_URL); });
  box.append(p, a);
  document.getElementById('root')!.replaceChildren(box);
}

/** Every Moshly app needs a login. Off to Moshly (inside Browshly: the frame signs in again), never twice within 30 s. */
function signIn() {
  try {
    if (Date.now() - Number(sessionStorage.getItem(REAUTH_AT_KEY) || 0) < 30_000) {
      showSignIn(t('Sign in to Moshly to use Tonic.'));
      return;
    }
    sessionStorage.setItem(REAUTH_AT_KEY, String(Date.now()));
  } catch { /* storage blocked: still go once per page load */ }
  createMoshlyShell({ app: 'tonic' }).reauth(SIGN_IN_URL);
}

/** Browshly signs the user in here (?token=, one use); then the app starts at / with the user's plan. */
async function start() {
  document.documentElement.lang = locale;
  document.title = t('Tonic · key, scale and BPM finder');
  applySkin(); // first, so the sign-in page wears the skin too
  if (location.pathname.startsWith('/auth/callback')) {
    const user = await signInWithToken(new URLSearchParams(location.search).get('token'));
    if (user) location.replace('/');
    else showSignIn(t('This sign-in link has expired or was for another app. Open Tonic from Moshly again.'));
    return;
  }
  if (signInNeeded()) { signIn(); return; }
  render(<App />, document.getElementById('root')!);
}
void start();
