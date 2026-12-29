// Counts visits and a few events with Umami, if the game was built with the address of its script and the id of
// the website (VITE_ANALYTICS_URL, VITE_ANALYTICS_ID). Neither is a secret: both end up in the page.
// It draws nothing from `rng`, and nothing in the game may depend on it.

import { APP, MUTED, TEST } from './config.js';

const URL = import.meta.env.VITE_ANALYTICS_URL, ID = import.meta.env.VITE_ANALYTICS_ID;
const LOCAL = ['', 'localhost', '127.0.0.1', '[::1]'];                // '' is a page opened from a file

// Called with the first picture on the screen, so that it holds nothing up, or by the screen for phones (fail.js), which has
// no picture and names an event to go with the visit. A visit counts once. Automated checks, test mode and the program for Windows are not visits.
let counted = false;
export function countVisit(event) {
  if (counted || !URL || !ID || !import.meta.env.PROD || APP || MUTED || TEST || LOCAL.includes(location.hostname)) return;
  counted = true;
  const script = document.createElement('script');
  script.defer = true;
  script.src = URL;
  script.dataset.websiteId = ID;
  script.dataset.doNotTrack = 'true';                                 // leaves out browsers that ask not to be tracked
  script.dataset.excludeSearch = script.dataset.excludeHash = 'true';  // the course is in the address: without this, each would be a page of its own
  if (event) script.onload = () => track(event);
  document.head.append(script);
}

// Does nothing while Umami is not there, which may be for good. The game never hears of anything going wrong.
export function track(name, data) {
  try { window.umami?.track(name, data)?.catch?.(() => {}); } catch { /* not the game's business */ }
}
