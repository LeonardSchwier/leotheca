import { App as CapacitorApp } from "@capacitor/app";
import { dismissTopOverlay, onOverlayPush } from "@leonardschwier/leoforma";

let backButtonListener: Promise<{ remove: () => void }> | null = null;

function handleBackButton(canGoBack: boolean): void {
  if (dismissTopOverlay("backbutton")) return;
  if (canGoBack) {
    window.history.back();
  } else {
    void CapacitorApp.exitApp();
  }
}

function ensureBackButtonListener(): void {
  if (backButtonListener) return;
  backButtonListener = CapacitorApp.addListener("backButton", (event) => {
    handleBackButton(event.canGoBack);
  });
}

export function installOverlayBackButton(): void {
  onOverlayPush(ensureBackButtonListener);
}

export function resetOverlayBackButtonForTests(): void {
  const pending = backButtonListener;
  backButtonListener = null;
  if (pending) void pending.then((handle) => handle.remove());
  installOverlayBackButton();
}

installOverlayBackButton();
