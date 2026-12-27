function locationEmail(address, place, note) {
  const name = place.trim().replace(/[\r\n]+/g, " ");
  const subject = "Facility Location Lab – Location request";
  const body = [
    "Hi Benjamin,",
    "Could you add " + name + " to Facility Location Lab?",
    note.trim().replace(/\r?\n/g, "\r\n"),
    "Thank you!",
  ].filter(Boolean).join("\r\n\r\n");
  return {
    body,
    href: "mailto:" + address + "?subject=" + encodeURIComponent(subject) +
      "&body=" + encodeURIComponent(body),
  };
}

if (typeof module !== "undefined") module.exports = locationEmail;
else {
  const dialog = $("locationRequest");
  const place = $("requestedPlace");
  const note = $("requestNote");
  const draft = $("draftRequest");
  const copy = $("copyRequest");
  const address = $("contactEmail").textContent.trim();
  $("requestRecipient").textContent = address;
  const message = () => locationEmail(address, place.value, note.value);
  function updateRequest() {
    $("requestStatus").textContent = "";
    copy.disabled = !place.value.trim();
    draft.setAttribute("aria-disabled", String(copy.disabled));
    if (copy.disabled) draft.removeAttribute("href");
    else draft.href = message().href;
  }
  for (const button of document.querySelectorAll(".request-location")) {
    button.onclick = () => {
      if (button.closest("#picker") && !place.value) place.value = $("query").value.trim().slice(0, 120);
      updateRequest();
      dialog.showModal();
    };
  }
  dialog.oninput = updateRequest;
  $("closeRequest").onclick = () => dialog.close();
  copy.onclick = async () => {
    try {
      await navigator.clipboard.writeText(message().body);
      $("requestStatus").textContent = "Copied. Paste the message into an email to " + address + ".";
    } catch {
      $("requestStatus").textContent = "Copy the location and notes above into your email.";
    }
  };
}
