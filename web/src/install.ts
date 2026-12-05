/** Chromium event, missing from the DOM typings. */
export interface InstallPromptEvent extends Event {
  prompt(): Promise<unknown>;
}

let pending: InstallPromptEvent | null = null;
const listeners = new Set<() => void>();

function update(next: InstallPromptEvent | null) {
  pending = next;
  for (const listener of listeners) listener();
}

// Registered at import time: the event can fire before React has rendered.
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    update(event as InstallPromptEvent);
  });
  window.addEventListener("appinstalled", () => update(null));
}

export const getInstallPrompt = () => pending;

export function subscribeInstallPrompt(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export async function install() {
  const event = pending;
  if (!event) return;
  // A prompt event can only be used once.
  update(null);
  await event.prompt();
}
