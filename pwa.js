if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("sw.js?v=3").catch(() => {});
  });
}

let deferredPrompt = null;
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  deferredPrompt = e;
  showInstallButton();
});

function showInstallButton() {
  if (document.getElementById("installBtn")) return;
  const b = document.createElement("button");
  b.id = "installBtn";
  b.type = "button";
  b.textContent = "📲 ആപ്പ് ഇൻസ്റ്റാൾ ചെയ്യുക";
  Object.assign(b.style, {
    position: "fixed", right: "14px", bottom: "14px", zIndex: 70,
    background: "#c99a3e", color: "#fff", border: "0", borderRadius: "999px",
    padding: "12px 18px", fontWeight: "700", fontFamily: "inherit", fontSize: ".88rem",
    boxShadow: "0 10px 24px -10px rgba(0,0,0,.4)", cursor: "pointer"
  });
  b.addEventListener("click", async () => {
    b.remove();
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    await deferredPrompt.userChoice;
    deferredPrompt = null;
  });
  document.body.appendChild(b);
}

window.addEventListener("appinstalled", () => {
  const b = document.getElementById("installBtn");
  if (b) b.remove();
});
