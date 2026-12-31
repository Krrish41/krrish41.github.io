// Everything here is an extra. Without it the page still has all texts, links and recordings.
import './recordings.js';
import { startMap } from './map.js';
import { startNight } from './night.js';

startMap();
startNight().catch(error => console.warn('The road stays a still picture:', error.message));