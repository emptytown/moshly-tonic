import { render } from 'preact';
import './styles/app.css';
import './styles/skin.css';
import './styles/legacy.css';
import { applySkin } from './lib/skin';
import { App } from './ui/App';

applySkin();
render(<App />, document.getElementById('root')!);
