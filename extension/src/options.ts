// Options page: grant or revoke GitMeme access to self-hosted
// GitHub Enterprise / GitLab servers. The service worker watches
// permission changes and registers the content script for granted hosts.

import { getCustomHostOrigins } from "./util/customHosts";

// @types/chrome here predates chrome.scripting and promise-based APIs
const browserApi = chrome as any;

const statusNode = document.getElementById("status");
const originInput = document.getElementById("origin") as HTMLInputElement;

function setStatus(text: string) {
  statusNode.textContent = text;
}

// Turn "gitlab.example.com", "https://gitlab.example.com/foo/bar" etc.
// into a match pattern like "https://gitlab.example.com/*"
function toPattern(value: string): string | null {
  let text = value.trim();
  if (!text) {
    return null;
  }
  if (!/^https?:\/\//i.test(text)) {
    text = "https://" + text;
  }
  try {
    const url = new URL(text);
    return `${url.protocol}//${url.hostname}/*`;
  } catch (err) {
    return null;
  }
}

async function renderSites() {
  const custom = await getCustomHostOrigins();

  const list = document.getElementById("sites");
  list.textContent = "";
  document.getElementById("none").style.display = custom.length ? "none" : "";

  custom.forEach((origin) => {
    const item = document.createElement("li");
    const label = document.createElement("span");
    label.textContent = origin.replace(/\/\*$/, "");
    const remove = document.createElement("button");
    remove.textContent = "Remove";
    remove.addEventListener("click", async () => {
      await browserApi.permissions.remove({ origins: [origin] });
      setStatus(`Removed ${label.textContent}.`);
      renderSites();
    });
    item.appendChild(label);
    item.appendChild(remove);
    list.appendChild(item);
  });
}

document.getElementById("add").addEventListener("submit", async (evt) => {
  evt.preventDefault();
  const pattern = toPattern(originInput.value);
  if (!pattern) {
    setStatus("That doesn't look like a URL.");
    return;
  }
  // Must be called directly from the click, before any other await
  const granted = await browserApi.permissions.request({ origins: [pattern] });
  if (granted) {
    originInput.value = "";
    setStatus(
      `Enabled on ${pattern.replace(/\/\*$/, "")}. Reload any open pages on that site.`
    );
  } else {
    setStatus("Permission was not granted.");
  }
  renderSites();
});

const prefill = new URLSearchParams(window.location.search).get("origin");
if (prefill) {
  originInput.value = prefill;
  setStatus("Click Enable to allow GitMeme on this site.");
}

renderSites();
