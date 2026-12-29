/* Optional account chip. Shows only for a signed-in visitor; invisible when sign-in is off (endpoint 404s). */
(function () {
  var hdr = document.querySelector("header.site .wrap");
  if (!hdr || !window.fetch) return;
  fetch("/api/auth/session", { credentials: "same-origin", cache: "no-store" })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (d) {
      if (!d) return; /* sign-in disabled: endpoint 404s, show nothing */
      var cta0 = hdr.querySelector("a.btn");
      if (!d.authenticated) {
        var s = document.createElement("a");
        s.href = "/login.html?next=" + encodeURIComponent(location.pathname + location.search);
        s.className = "acct-signin"; s.textContent = "Sign in";
        s.style.cssText = "margin-left:12px;text-decoration:none;color:inherit;font-weight:600;font-size:14px";
        hdr.insertBefore(s, cta0 || null);
        return;
      }
      var a = document.createElement("a");
      a.href = "/account.html"; a.className = "acct-chip"; a.setAttribute("aria-label", "My account");
      a.style.cssText = "display:inline-flex;align-items:center;gap:8px;margin-left:12px;text-decoration:none;color:inherit;font-weight:600;font-size:14px";
      if (d.picture) {
        var i = document.createElement("img");
        i.src = d.picture; i.alt = ""; i.width = 28; i.height = 28; i.referrerPolicy = "no-referrer";
        i.style.cssText = "border-radius:50%;object-fit:cover";
        a.appendChild(i);
      }
      var n = document.createElement("span");
      n.textContent = (d.name || d.email || "My account").split(/[ @]/)[0];
      a.appendChild(n);
      var cta = hdr.querySelector("a.btn");
      hdr.insertBefore(a, cta || null);
    })
    .catch(function () {});
})();
