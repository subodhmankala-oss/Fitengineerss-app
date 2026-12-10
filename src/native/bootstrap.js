// Imported first in main.jsx so /api calls are routed to the server before
// any other module can make one. No-op on the website.
import { installNativeFetch } from './platform.js';
import { installNativePush } from './push.js';

installNativeFetch();
installNativePush();
