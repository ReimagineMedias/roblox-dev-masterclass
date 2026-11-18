import { THEME_KEY } from "@/lib/storage-keys";

const small = "(width <= 520px) and (resolution < 1.5dppx)";
const medium = "(width <= 520px) and (resolution < 2.5dppx), (width <= 760px) and (resolution < 1.5dppx)";
const sizes = [[small, 480], [medium, 680]] as const;

function asset(theme: string, width: number, format: "webp" | "avif") {
  const suffix = format === "webp" && width === 926 ? "" : `-${width}`;
  return `/yard/yard-${theme}${suffix}.${format}`;
}

function variants(width: number) {
  return ["day", "dusk"].map((theme) => {
    const webp = `url("${asset(theme, width, "webp")}")`;
    const avif = `url("${asset(theme, width, "avif")}")`;
    return `--yard-${theme}-webp: ${webp}; --yard-${theme}-modern: image-set(${avif} type("image/avif"), ${webp} type("image/webp"));`;
  }).join("");
}

const dusk = "--yard-webp: var(--yard-dusk-webp); --yard-modern: var(--yard-dusk-modern);";
const posterStyles = `
  .yard-poster {
    ${variants(926)}
    --yard-webp: var(--yard-day-webp);
    --yard-modern: var(--yard-day-modern);
    background-image: var(--yard-webp);
  }
  @supports (background-image: image-set(url("") type("image/avif"))) {
    .yard-poster { background-image: var(--yard-modern); }
  }
  ${[...sizes].reverse().map(([query, width]) => `@media ${query} { .yard-poster { ${variants(width)} } }`).join("\n")}
  @media (prefers-color-scheme: dark) {
    :root:not([data-theme="light"]) .yard-poster { ${dusk} }
  }
  :root[data-theme="dark"] .yard-poster { ${dusk} }
`;

// The export inserts this before stylesheets. The poster itself renders
// through CSS, including on client navigation and with scripting off.
export const preloadYardPoster = `(function() {
  if (!CSS.supports("background-image", 'image-set(url("") type("image/avif"))')) return;
  var theme;
  try { theme = localStorage.getItem(${JSON.stringify(THEME_KEY)}); } catch {}
  var dark = theme === "dark" || (theme !== "light" && matchMedia("(prefers-color-scheme: dark)").matches);
  var sizes = ${JSON.stringify(sizes)};
  var width = sizes.find(function(size) { return matchMedia(size[0]).matches; })?.[1] ?? 926;
  var link = document.createElement("link");
  link.rel = "preload";
  link.as = "image";
  link.type = "image/avif";
  link.setAttribute("fetchpriority", "high");
  link.href = "/yard/yard-" + (dark ? "dusk" : "day") + "-" + width + ".avif";
  document.head.appendChild(link);
})();`;

export function YardPoster() {
  return (
    <>
      <style>{posterStyles}</style>
      <div
        className="yard-poster"
        role="img"
        aria-label="The Beacon Yard from above, with a beacon crystal in the middle and six coin pads in a ring."
      />
    </>
  );
}
