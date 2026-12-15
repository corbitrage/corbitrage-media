(function () {
  var a = document.getElementById("advertisements");
  if (!a) return;
  var wrap = a.querySelector(".wrap");
  var details = a.querySelector("details");
  if (!wrap || !details) return;

  var tab = document.createElement("button");
  tab.type = "button";
  tab.className = "ad-tab";
  tab.textContent = "ADVERTISEMENT";
  tab.setAttribute("aria-controls", "advertisements");
  tab.setAttribute("aria-expanded", "false");
  tab.setAttribute("aria-label", "Open advertisements: third-party offers and platforms");

  var close = document.createElement("button");
  close.type = "button";
  close.className = "corb-ad-close";
  close.setAttribute("aria-label", "Close advertisements");
  close.innerHTML = "&times;";
  wrap.insertBefore(close, wrap.firstChild);

  a.classList.add("ad-side");
  a.hidden = true;
  a.setAttribute("role", "dialog");
  a.setAttribute("aria-label", "Advertisements: third-party offers and platforms");

  function open() {
    details.open = true;
    a.hidden = false;
    tab.hidden = true;
    tab.setAttribute("aria-expanded", "true");
    document.addEventListener("keydown", onKey);
    close.focus();
  }
  function shut() {
    a.hidden = true;
    tab.hidden = false;
    tab.setAttribute("aria-expanded", "false");
    document.removeEventListener("keydown", onKey);
    tab.focus();
  }
  function onKey(e) { if (e.key === "Escape") shut(); }

  tab.addEventListener("click", open);
  close.addEventListener("click", shut);
  document.body.appendChild(tab);
})();
