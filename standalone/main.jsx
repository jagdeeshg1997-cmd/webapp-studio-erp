// Single-file HTML version: starts the in-browser server, then the normal app.
import { installLocalApi } from './local-api.js';

installLocalApi()
  .then(() => import('../src/main.jsx'))
  .catch((e) => {
    document.getElementById('root').innerHTML = '';
    const p = document.createElement('p');
    p.style.cssText = 'font:16px system-ui;padding:40px;color:#B42318';
    p.textContent = `The ERP could not start in this browser: ${e.message}`;
    document.getElementById('root').appendChild(p);
  });
