// Per-site (GitHub vs GitLab) behaviour for the content script.
//
// Anything that depends on the host's DOM or conventions lives here, so the
// rest of the content script can stay site-agnostic.

import getLoggedInUser from "./shared/auth/getLoggedInUser";
import getGithubContext from "./shared/auth/getGithubContext";
import { getGithubInfo } from "./shared/auth/githubInfo";

export interface SiteUser {
  id: string;
  avatar: string | null;
}

export interface SiteUserInfo {
  // Used for API auth. Only set when the user has logged in to GitMeme.
  id: string | null;
  token: string | null;
  avatar: string | null;
  // The org/group the page belongs to, for per-context stats. May be null.
  context: string | null;
}

export interface SiteAdapter {
  name: "github" | "gitlab";
  // Character that starts a meme token, e.g. "/" for "/shipit"
  tokenPrefix: string;
  // Whether submitting the enclosing <form> is the way comments are posted.
  // GitLab's Vue forms swallow submit events and post from button handlers.
  usesFormSubmit: boolean;
  getLoggedInUser(): SiteUser | null;
  // Key for remembering the user's image picks in local extension storage
  getStorageUserId(): string | null;
  getUserInfo(): Promise<SiteUserInfo>;
  // Whether the GitMeme login in userInfo can be used on this page
  isLoggedIn(userInfo: SiteUserInfo | null): boolean;
  getContext(): string | null;
  isEditorTextarea(node: HTMLElement): boolean;
  getInitialInputs(): Array<HTMLElement>;
  getPreviewButton(input: HTMLElement): HTMLElement | null;
  // Is this click on a button that will post the text in `input`?
  isSubmitClick(target: HTMLElement, input: HTMLElement): boolean;
  toolbarButtonClassName: string;
  toolbarButtonItemClassName: string;
  insertToolbarButton(toolbar: HTMLElement, button: HTMLElement): void;
}

// Public GitLab instances where it's fine to send the group name to the
// GitMeme API as a stats context. Self-hosted instances enabled at runtime are
// not in this list, so their (possibly private) host and group names are not
// sent anywhere.
const PUBLIC_GITLAB_HOSTS = ["gitlab.com", "gitlab.gnome.org", "salsa.debian.org"];

const githubAdapter: SiteAdapter = {
  name: "github",
  tokenPrefix: "/",
  usesFormSubmit: true,
  getLoggedInUser,
  getStorageUserId() {
    const user = getLoggedInUser();
    return user ? user.id : null;
  },
  async getUserInfo() {
    return getGithubInfo();
  },
  isLoggedIn(userInfo) {
    // Only use the GitMeme login if it's for the GitHub account that's
    // signed in on this page.
    const loggedInUser = getLoggedInUser();
    return !!(
      userInfo &&
      userInfo.id &&
      userInfo.token &&
      loggedInUser &&
      loggedInUser.id === userInfo.id
    );
  },
  getContext: getGithubContext,
  isEditorTextarea(node) {
    return node.tagName.toLowerCase() === "textarea";
  },
  getInitialInputs() {
    return Array.from(
      document.querySelectorAll("#new_comment_field, #issue_body")
    ) as Array<HTMLElement>;
  },
  getPreviewButton(input) {
    const form = input.closest("form");
    return form ? form.querySelector("button.preview-tab") : null;
  },
  isSubmitClick(target, _input) {
    const button = target.closest("button");
    return (
      !!button &&
      button.getAttribute("data-variant") === "primary" &&
      !!button.closest("[data-testid='markdown-editor-footer']")
    );
  },
  toolbarButtonClassName: "d-inline-block mr-3",
  toolbarButtonItemClassName: "toolbar-item",
  insertToolbarButton(toolbar, button) {
    toolbar.appendChild(button);
  },
};

const GITLAB_TEXTAREA_SELECTOR = "textarea.js-gfm-input, textarea.note-textarea";

const GITLAB_SUBMIT_SELECTOR = [
  ".btn-confirm",
  ".js-comment-button",
  "[data-testid='close-reopen-button']",
  "button[type='submit']",
].join(",");

// The smallest ancestor of the input that also contains its submit buttons
function getGitlabFormScope(input: HTMLElement): HTMLElement | null {
  const form = input.closest("form");
  if (form) {
    return form;
  }
  let node = input.parentElement;
  while (node && node !== document.body) {
    if (node.querySelector(GITLAB_SUBMIT_SELECTOR)) {
      return node;
    }
    node = node.parentElement;
  }
  return null;
}

// GitLab exposes the current user in its inline `gon` script, which a content
// script can read as text even though it can't see `window.gon`.
function getGitlabUser(): SiteUser | null {
  const scripts = Array.from(document.querySelectorAll("script:not([src])"));
  for (const script of scripts) {
    const text = script.textContent || "";
    const nameMatch = text.match(/gon\.current_username\s*=\s*"([^"]+)"/);
    if (nameMatch) {
      const avatarMatch = text.match(
        /gon\.current_user_avatar_url\s*=\s*"([^"]+)"/
      );
      return {
        id: nameMatch[1],
        avatar: avatarMatch ? avatarMatch[1].replace(/\\u0026/g, "&") : null,
      };
    }
  }
  return null;
}

function getGitlabContext(): string | null {
  const host = window.location.hostname;
  if (PUBLIC_GITLAB_HOSTS.indexOf(host) < 0) {
    return null;
  }
  const group = window.location.pathname.split("/")[1];
  if (!group || group === "-") {
    return null;
  }
  // Prefix with the host so it can't collide with a GitHub org name.
  // (No "/" allowed: the API uses it in Firestore document IDs.)
  return `${host}:${group}`;
}

const gitlabAdapter: SiteAdapter = {
  name: "gitlab",
  // GitLab uses "/" for its own quick actions (/close, /merge, ...)
  tokenPrefix: "=",
  usesFormSubmit: false,
  getLoggedInUser: getGitlabUser,
  getStorageUserId() {
    const user = getGitlabUser();
    return user ? `${window.location.host}:${user.id}` : null;
  },
  async getUserInfo() {
    // GitMeme accounts are GitHub-based. If the user has logged in, use that
    // account here too; otherwise they are anonymous.
    const info = await getGithubInfo();
    return {
      id: info.token ? info.id : null,
      token: info.token,
      avatar: info.token ? info.avatar : null,
      context: getGitlabContext(),
    };
  },
  isLoggedIn(userInfo) {
    // GitLab pages carry no GitHub identity to check against, so trust
    // the stored GitMeme login.
    return !!(userInfo && userInfo.id && userInfo.token);
  },
  getContext: getGitlabContext,
  isEditorTextarea(node) {
    return node.matches(GITLAB_TEXTAREA_SELECTOR);
  },
  getInitialInputs() {
    // GitLab renders its editors lazily; they are picked up on focus.
    return [];
  },
  getPreviewButton(input) {
    const field = input.closest(".md-area");
    return field ? field.querySelector(".js-md-preview-button") : null;
  },
  isSubmitClick(target, input) {
    const button = target.closest(GITLAB_SUBMIT_SELECTOR);
    if (!button) {
      return false;
    }
    const scope = getGitlabFormScope(input);
    return !!scope && scope.contains(button);
  },
  toolbarButtonClassName: "gl-inline-block",
  toolbarButtonItemClassName: "__gitlabToolbarItem",
  insertToolbarButton(toolbar, button) {
    // The toolbar ends in a growing spacer div; appending after it would
    // push the button to the far right, away from GitLab's own buttons.
    const spacer = Array.from(toolbar.children).find((child) =>
      child.classList.contains("gl-grow")
    );
    toolbar.insertBefore(button, spacer || null);
  },
};

function getSiteName(): string {
  const metaTag = document.head.querySelector(
    'meta[property="og:site_name"]'
  ) as HTMLMetaElement | null;
  return metaTag && metaTag.content ? metaTag.content.toLowerCase() : "";
}

function detectSite(): SiteAdapter | null {
  const siteName = getSiteName();
  // Need to support Github Enterprise too, so check that the page is in fact Github
  if (siteName.startsWith("github")) {
    return githubAdapter;
  }
  if (
    siteName.startsWith("gitlab") ||
    // Instances can rebrand, but GitLab pages always carry these
    (document.body.hasAttribute("data-page") &&
      document.querySelector("meta[name='csrf-token']") &&
      document.querySelector(".js-gfm-input, #js-vue-app, .layout-page"))
  ) {
    return gitlabAdapter;
  }
  return null;
}

let currentSite: SiteAdapter | null | undefined;

export function getSite(): SiteAdapter | null {
  if (currentSite === undefined) {
    currentSite = detectSite();
  }
  return currentSite;
}

// The site the content script is running on. Only valid once getSite()
// has returned an adapter.
export function site(): SiteAdapter {
  return getSite() as SiteAdapter;
}
