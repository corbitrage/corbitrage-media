(function () {
  var a = document.getElementById("advertisements");
  if (!a) return;
  var KEY = "corbAdClosed";
  try { if (sessionStorage.getItem(KEY) === "1") { a.hidden = true; return; } } catch (e) {}
  var close = document.createElement("button");
  close.type = "button";
  close.className = "corb-ad-close";
  close.setAttribute("aria-label", "Close advertisements");
  close.innerHTML = "&times;";
  function shut() {
    a.classList.remove("ad-popup");
    a.hidden = true;
    try { sessionStorage.setItem(KEY, "1"); } catch (e) {}
    document.removeEventListener("keydown", onKey);
  }
  function onKey(e) { if (e.key === "Escape") shut(); }
  close.addEventListener("click", shut);
  function show() {
    var wrap = a.querySelector(".wrap");
    if (!wrap) return;
    wrap.insertBefore(close, wrap.firstChild);
    a.classList.add("ad-popup");
    document.addEventListener("keydown", onKey);
  }
  setTimeout(show, 4000);
})();
