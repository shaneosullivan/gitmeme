// @types/chrome here predates chrome.scripting and promise-based APIs
const browserApi = chrome as any;

// Hosts the extension gets from its manifest. Any other granted host was
// added by the user at runtime (a self-hosted GitHub Enterprise or GitLab).
function getBuiltinOrigins(): Array<string> {
  const manifest = chrome.runtime.getManifest();
  const origins: Array<string> = [...(manifest.host_permissions || [])];
  (manifest.content_scripts || []).forEach((script) => {
    origins.push(...(script.matches || []));
  });
  return origins;
}

export async function getCustomHostOrigins(): Promise<Array<string>> {
  const builtin = getBuiltinOrigins();
  const { origins = [] } = await browserApi.permissions.getAll();
  return origins.filter(
    (origin) => /^https?:\/\//.test(origin) && builtin.indexOf(origin) < 0
  );
}
