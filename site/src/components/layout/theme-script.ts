/**
 * Runs before first paint: applies the stored theme (or none, so the
 * prefers-color-scheme rule in tokens.css decides) and marks the page as
 * scripted, so lesson mode can hide inactive steps without a flash. It also
 * writes the reader's operating system (saved choice, else detected) to
 * <html data-os>, which Platforms blocks use to show the right pane at first paint.
 */
export const themeBootstrap = `(function(){try{var t=localStorage.getItem("beacon-yard:theme");if(t==="light"||t==="dark")document.documentElement.setAttribute("data-theme",t);}catch(e){}var d=document.documentElement;try{var o=localStorage.getItem("beacon-yard:os");if(o!=="windows"&&o!=="macos"&&o!=="linux"){var u=(navigator.platform||"")+" "+navigator.userAgent;o=/Mac|iPhone|iPad/i.test(u)?"macos":(/Linux|X11|CrOS/i.test(u)&&!/Android/i.test(u)?"linux":"windows");}d.setAttribute("data-os",o);}catch(e){}d.classList.add("js");})();`;
