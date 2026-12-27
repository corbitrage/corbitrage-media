/* Prefill the enquiry form from the visitor's own signed-in account. Never submits; fields stay editable. */
(function () {
  var form = document.getElementById("lead-form");
  if (!form || !window.fetch) return;
  fetch("/api/auth/session", { credentials: "same-origin", cache: "no-store" })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (d) {
      if (!d || !d.authenticated) return;
      var any = false;
      [["f-name", d.name], ["f-email", d.email], ["f-phone", d.phoneNumber]].forEach(function (p) {
        var el = document.getElementById(p[0]);
        if (el && p[1] && !el.value) { el.value = p[1]; any = true; }
      });
      if (any) {
        var note = document.createElement("p");
        note.className = "prefill-note"; note.style.cssText = "font-size:13px;margin:0 0 10px;color:#607080";
        note.textContent = "Some details were filled from your Corbitrage account. You can change them before sending.";
        form.insertBefore(note, form.firstChild);
      }
    })
    .catch(function () {});
})();
