import { mountApp } from './screens/app';

const app = document.querySelector<HTMLElement>('#app');
const toastRoot = document.querySelector<HTMLElement>('#toast-root');
if (!app || !toastRoot) {
  throw new Error('Missing #app or #toast-root');
}

mountApp(app, toastRoot);
