import { getTokenHeadless } from "./shared/auth/getToken";
import { GithubInfo } from "./shared/auth/githubInfo";
import { getCustomHostOrigins } from "./util/customHosts";

chrome.runtime.onMessage.addListener(
  (
    message: { data: string; githubInfo: GithubInfo },
    _sender,
    callback: Function
  ) => {
    if (message.data === "login") {
      if (!message.githubInfo) {
        console.error(
          "Github Info must be sent to the service worker to log in"
        );
        callback(false);
      } else {
        getTokenHeadless(
          true,
          (err) => {
            callback(!err);
          },
          message.githubInfo
        );
      }
    } else {
      return false;
    }
    return true;
  }
);

// ---------------------------------------------------------------------------
// Self-hosted GitHub Enterprise / GitLab support.
//
// Hosts listed in the manifest get the content script automatically. Users
// can grant access to any other host at runtime (see options.html). Granted
// hosts are the source of truth: whenever they change, the dynamic content
// script registration is rebuilt to match them.

const browserApi = chrome as any;

const CUSTOM_SCRIPT_ID = "gitmeme-custom-hosts";
const CONTEXT_MENU_ID = "gitmeme-enable-site";

async function syncCustomHostScripts() {
  const customOrigins = await getCustomHostOrigins();

  const existing = await browserApi.scripting.getRegisteredContentScripts({
    ids: [CUSTOM_SCRIPT_ID],
  });
  if (existing.length > 0) {
    await browserApi.scripting.unregisterContentScripts({ ids: [CUSTOM_SCRIPT_ID] });
  }

  if (customOrigins.length > 0) {
    await browserApi.scripting.registerContentScripts([
      {
        id: CUSTOM_SCRIPT_ID,
        matches: customOrigins,
        js: ["build/contentScript.js"],
        css: ["build/style.css"],
        runAt: "document_idle",
      },
    ]);
  }
}

function sync() {
  syncCustomHostScripts().catch((err) =>
    console.error("Failed to register content scripts for custom hosts", err)
  );
}

chrome.runtime.onInstalled.addListener(() => {
  sync();
  chrome.contextMenus.create({
    id: CONTEXT_MENU_ID,
    title: "Enable GitMeme on this site",
    contexts: ["action"],
  });
});
chrome.runtime.onStartup.addListener(sync);
chrome.permissions.onAdded.addListener(sync);
chrome.permissions.onRemoved.addListener(sync);

// Right-click the toolbar icon -> open the options page with this tab's site
// filled in. Permission requests need a click on an extension page.
chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId !== CONTEXT_MENU_ID) {
    return;
  }
  let query = "";
  if (tab && tab.url && /^https?:\/\//.test(tab.url)) {
    query = "?origin=" + encodeURIComponent(new URL(tab.url).origin);
  }
  chrome.tabs.create({ url: chrome.runtime.getURL("options.html" + query) });
});
