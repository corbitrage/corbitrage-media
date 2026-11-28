(() => {
  const panel = document.getElementById("corb-ad-panel");
  const closeButton = panel && panel.querySelector("[data-close-ads]");
  if (!panel || !closeButton) return;
  closeButton.addEventListener("click", () => {
    panel.hidden = true;
  });
})();