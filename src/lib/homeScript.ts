/** Set once this browser has opened the dashboard (lib/homeGate.ts). Its own file: the server layout reads it too. */
export const STARTED_KEY = "coverage:started";

/** Runs before the first paint (app/layout.tsx): someone coming back to "/" gets the loading spinner, not the landing. */
export const HOME_SCRIPT = `try{if(location.pathname==="/"&&(localStorage.getItem("${STARTED_KEY}")||/[?&](demo|tour|server|signin)=/.test(location.search)))document.documentElement.dataset.home="app"}catch(e){}`;
