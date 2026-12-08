import { render } from 'preact';
import './styles/app.css';
import './styles/skin.css';
import './styles/legacy.css';
import { applySkin } from './lib/skin';
import { App } from './ui/App';
import { signInWithToken } from './state/plan';

/** Browshly signs the user in here (?token=, one use); then the app starts at / with the user's plan. */
async function start() {
  if (location.pathname.startsWith('/auth/callback')) {
    await signInWithToken(new URLSearchParams(location.search).get('token'));
    location.replace('/');
    return;
  }
  applySkin();
  render(<App />, document.getElementById('root')!);
}
void start();
