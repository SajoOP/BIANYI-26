import './ui/styles.css';
import { BianyiApp } from './ui/app.ts';

const root = document.querySelector<HTMLElement>('#app');
if (root) {
  new BianyiApp(root);
}
