// App entry (owner D). Styles load in cascade order: fonts, tokens, base, shared components, shell; screens import
// their own CSS (map.css: B), print.css carries the Brief's paged layout.
import { render } from 'preact';
import { App } from './app/App.tsx';
import './styles/fonts.css';
import './styles/tokens.css';
import './styles/base.css';
import './styles/ui.css';
import './styles/shell.css';
import './styles/kit.css';
import './styles/print.css';

const root = document.getElementById('app');
if (root) render(<App />, root);
