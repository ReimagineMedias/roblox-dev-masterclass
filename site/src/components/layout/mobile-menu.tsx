"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";

export function MobileMenu({ children }: { children: ReactNode }) {
  const menu = useRef<HTMLDetailsElement>(null);
  const pathname = usePathname();

  useEffect(() => {
    const details = menu.current;
    if (!details) return;
    const close = (restoreFocus: boolean) => {
      if (!details.open) return;
      details.open = false;
      if (restoreFocus) details.querySelector("summary")?.focus({ preventScroll: true });
    };

    close(details.contains(document.activeElement));
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented || document.querySelector("dialog[open]")) return;
      if (details.open) {
        event.preventDefault();
        close(true);
      }
    };
    const onClick = (event: MouseEvent) => {
      if (event.target instanceof Node && !details.contains(event.target)) {
        close(details.contains(document.activeElement) || document.activeElement === document.body);
      }
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("click", onClick);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("click", onClick);
    };
  }, [pathname]);

  return (
    <details className="site-menu" ref={menu}>
      <summary className="icon-button" aria-label="Menu">
        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
          <path d="M4 8h16M4 16h16" stroke="currentColor" strokeWidth="1.5" fill="none" />
        </svg>
      </summary>
      {children}
    </details>
  );
}
