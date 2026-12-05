import { useSyncExternalStore } from "react";
import { getInstallPrompt, install, subscribeInstallPrompt } from "../install";

const isStandalone = () => window.matchMedia("(display-mode: standalone)").matches;
const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent);

export function InstallButton() {
  const prompt = useSyncExternalStore(subscribeInstallPrompt, getInstallPrompt);

  if (isStandalone()) return null;
  if (prompt) {
    return (
      <button type="button" onClick={install}>
        Installer l'application
      </button>
    );
  }
  // iOS offers no install prompt: the user has to do it from the share menu.
  if (isIos()) {
    return <p>Pour installer l'application : Partager, puis « Sur l'écran d'accueil ».</p>;
  }
  return null;
}
