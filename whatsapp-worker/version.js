const LIVE_WHATSAPP_WEB_SCRIPT = "https://web.whatsapp.com/sw.js";
const LIVE_VERSION_HEADERS = {
  "sec-fetch-site": "none",
  "user-agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
};

function validVersion(version) {
  return Array.isArray(version)
    && version.length === 3
    && version.every(value => Number.isInteger(value) && value >= 0)
    && version[0] === 2
    && version[1] === 3000
    && version[2] > 0;
}

/**
 * WhatsApp periodically changes the spelling/spacing of the client_revision
 * property in sw.js. Compact whitespace before parsing so both the plain and
 * obfuscated forms are supported.
 */
export function parseLiveWhatsAppWebVersion(scriptText) {
  const compact = String(scriptText || "")
    .replace(/\\\\(["'\\\\])/g, "$1")
    .replace(/\\s+/g, "");
  const match = compact.match(/client_revision["']?(?:=|:)(\\d+)/i);
  if (!match?.[1]) return null;

  const revision = Number(match[1]);
  if (!Number.isSafeInteger(revision) || revision <= 0) return null;
  return [2, 3000, revision];
}

/**
 * Resolve from WhatsApp's live web client first. The Baileys-maintainer
 * version is the fallback when WhatsApp's public script is unreachable or
 * its client_revision format changes.
 */
export async function resolveWhatsAppVersion({
  fetchImpl = globalThis.fetch,
  fetchRepositoryVersion,
  timeoutMs = 12000
} = {}) {
  let liveError = null;
  if (typeof fetchImpl === "function") {
    try {
      const response = await fetchImpl(LIVE_WHATSAPP_WEB_SCRIPT, {
        method: "GET",
        headers: LIVE_VERSION_HEADERS,
        signal: AbortSignal.timeout(timeoutMs)
      });
      if (!response?.ok) {
        throw new Error(`WhatsApp Web version endpoint returned HTTP ${response?.status ?? "unknown"}`);
      }
      const text = await response.text();
      const version = parseLiveWhatsAppWebVersion(text);
      if (!validVersion(version)) {
        throw new Error("Could not parse a valid client_revision from WhatsApp Web sw.js");
      }
      return { version, source: "whatsapp-web-live", isLatest: true };
    } catch (error) {
      liveError = error;
    }
  } else {
    liveError = new Error("Fetch is unavailable for live WhatsApp Web version lookup");
  }

  if (typeof fetchRepositoryVersion === "function") {
    try {
      const result = await fetchRepositoryVersion();
      if (validVersion(result?.version)) {
        return {
          version: result.version,
          source: result.isLatest ? "baileys-maintainer" : "baileys-bundled",
          isLatest: Boolean(result.isLatest),
          warning: liveError?.message || null
        };
      }
      if (result?.error) {
        liveError = new Error(result.error.message || "Baileys version lookup failed");
      }
    } catch (error) {
      liveError = new Error(
        [liveError?.message, error?.message].filter(Boolean).join("; ")
      );
    }
  }

  return {
    version: null,
    source: "baileys-default",
    isLatest: false,
    warning: liveError?.message || "No WhatsApp Web version source was available"
  };
}
