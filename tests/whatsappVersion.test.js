import test from "node:test";
import assert from "node:assert/strict";
import {
  parseLiveWhatsAppWebVersion,
  resolveWhatsAppVersion
} from "../whatsapp-worker/version.js";

test("parses a plain WhatsApp Web client_revision", () => {
  assert.deepEqual(
    parseLiveWhatsAppWebVersion('var config={"client_revision":1056109635};'),
    [2, 3000, 1056109635]
  );
});

test("parses the spaced client_revision form returned by WhatsApp Web", () => {
  assert.deepEqual(
    parseLiveWhatsAppWebVersion('var config={"c l i e n t_r e v i s i o n":1056109635};'),
    [2, 3000, 1056109635]
  );
});

test("returns null when the live script contains no valid revision", () => {
  assert.equal(parseLiveWhatsAppWebVersion("self.addEventListener('fetch', () => {})"), null);
  assert.equal(parseLiveWhatsAppWebVersion('{"client_revision":0}'), null);
});

test("prefers the live WhatsApp Web version over the repository snapshot", async () => {
  let repoLookups = 0;
  const result = await resolveWhatsAppVersion({
    fetchImpl: async () => ({
      ok: true,
      text: async () => 'var config={"client_revision":1056109635};'
    }),
    fetchRepositoryVersion: async () => {
      repoLookups += 1;
      return { version: [2, 3000, 1043857760], isLatest: true };
    }
  });

  assert.deepEqual(result.version, [2, 3000, 1056109635]);
  assert.equal(result.source, "whatsapp-web-live");
  assert.equal(repoLookups, 0);
});

test("falls back to the Baileys maintainer version when the live endpoint fails", async () => {
  const result = await resolveWhatsAppVersion({
    fetchImpl: async () => { throw new Error("live endpoint unavailable"); },
    fetchRepositoryVersion: async () => ({
      version: [2, 3000, 1054953954],
      isLatest: true
    })
  });

  assert.deepEqual(result.version, [2, 3000, 1054953954]);
  assert.equal(result.source, "baileys-maintainer");
  assert.match(result.warning, /live endpoint unavailable/);
});

test("uses the bundled Baileys version as a marked last resort", async () => {
  const result = await resolveWhatsAppVersion({
    fetchImpl: async () => { throw new Error("live endpoint unavailable"); },
    fetchRepositoryVersion: async () => ({
      version: [2, 3000, 1043857760],
      isLatest: false
    })
  });

  assert.deepEqual(result.version, [2, 3000, 1043857760]);
  assert.equal(result.source, "baileys-bundled");
});

test("returns Baileys default when neither version source is available", async () => {
  const result = await resolveWhatsAppVersion({
    fetchImpl: async () => { throw new Error("live endpoint unavailable"); },
    fetchRepositoryVersion: async () => { throw new Error("repository endpoint unavailable"); }
  });

  assert.equal(result.version, null);
  assert.equal(result.source, "baileys-default");
  assert.match(result.warning, /repository endpoint unavailable/);
});
