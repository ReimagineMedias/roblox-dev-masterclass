/**
 * Exported pages load Next's client chunks with async scripts. On a fast
 * connection they run before the first paint, so the page's largest paint
 * waits for hydration, and Lighthouse's simulated throttling then counts every
 * script as part of the LCP. This removes those scripts (and their
 * low-priority preloads) and returns a small loader that adds them once the
 * largest paint has happened, with load and a timeout as fallbacks for
 * browsers without LCP reporting, background tabs and failed requests.
 *
 * `painted` is a JavaScript expression over `entry` (a largest-contentful-paint
 * entry) that says the paint the page waits for has happened. With
 * `afterFrame`, a browser that reports LCP waits for it (or the 2 s deadline)
 * and never uses the load fallback, because it can present the first frame
 * well after load (headless Chrome does) and scripts started before then delay
 * it again; a browser without LCP reporting starts at the frame after load.
 */
export function deferHydration(html: string, page: string, painted: string, afterFrame = false): { html: string; loader: string } {
  const chunks: string[] = [];
  const withoutScripts = html.replace(/<script src="(\/_next\/static\/chunks\/[\w.-]+\.js)" async=""><\/script>/g, (_, src: string) => {
    chunks.push(src);
    return "";
  });
  if (!chunks.some((src) => src.includes("/turbopack-"))) {
    throw new Error(`The ${page} export no longer matches Next's expected script markup.`);
  }
  const loader = `<script>(function(){
    var urls=${JSON.stringify(chunks)};
    var observer, started=false;
    function start() {
      if(started) return;
      started=true;
      clearTimeout(deadline);
      observer?.disconnect();
      urls.forEach(function(src){
        var script=document.createElement("script");
        script.src=src;
        document.head.appendChild(script);
      });
    }
    var deadline=setTimeout(start,2000);
    if(window.PerformanceObserver?.supportedEntryTypes?.includes("largest-contentful-paint")) {
      observer=new PerformanceObserver(function(list){
        if(list.getEntries().some(function(entry){return ${painted};})) start();
      });
      observer.observe({type:"largest-contentful-paint",buffered:true});
    }
    ${
      afterFrame
        ? 'if(!window.PerformanceObserver?.supportedEntryTypes?.includes("largest-contentful-paint")) window.addEventListener("load",function(){requestAnimationFrame(function(){setTimeout(start,0);});},{once:true});'
        : 'window.addEventListener("load",function(){setTimeout(start,200);},{once:true});'
    }
  })();</script>`;
  return {
    html: withoutScripts.replace(/<link rel="preload" as="script" fetchPriority="low" href="\/_next\/static\/chunks\/[\w.-]+\.js"\/>/g, ""),
    loader,
  };
}

/** Preload links for the Inter and Manrope Latin fonts in an export, so text paints in its own font the first time. */
export function latinFontPreloads(media: string[]): string {
  const fonts = media.filter((name) => /^(inter|manrope)-latin-wght-normal\.[\w.-]+\.woff2$/.test(name));
  if (fonts.length !== 2) throw new Error(`Expected the Inter and Manrope Latin fonts in the export, found ${fonts.length}.`);
  return fonts.map((name) => `<link rel="preload" as="font" type="font/woff2" crossorigin href="/_next/static/media/${name}"/>`).join("");
}
