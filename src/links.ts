// A link on the page never moves the window away from the app. A link to the web opens
// in the browser. This covers a link in a lesson and one a component draws.

import { openUrl } from "@tauri-apps/plugin-opener";

/**
 * Whether a link leads out of the app: to the web, or to a mail or phone address. Such a
 * link opens in the person's browser or mail program.
 */
export function leadsOutside(address: string): boolean {
  return /^(https?:\/\/|mailto:|tel:)/i.test(address);
}

export function watchLinks(): void {
  const onClick = (event: MouseEvent) => {
    const anchor = event.target instanceof Element ? event.target.closest("a[href]") : null;
    const address = anchor?.getAttribute("href");
    // A place on the same card is left to the page.
    if (!address || address.startsWith("#")) return;
    event.preventDefault();
    if (leadsOutside(address)) void openUrl(address);
  };
  document.addEventListener("click", onClick);
  document.addEventListener("auxclick", onClick);
}
