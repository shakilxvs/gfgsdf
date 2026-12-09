import test from "node:test";
import assert from "node:assert/strict";
import { normalizeFirebaseEmail } from "../src/firebaseEmail.js";

test("Firebase member email accepts valid addresses containing s characters", () => {
  assert.equal(
    normalizeFirebaseEmail("tonguepressbusiness@gmail.com"),
    "tonguepressbusiness@gmail.com"
  );
  assert.equal(
    normalizeFirebaseEmail(" Support.Team+Tasks@Example.COM "),
    "support.team+tasks@example.com"
  );
});

test("Firebase member email requires exactly one valid address", () => {
  assert.equal(normalizeFirebaseEmail(""), null);
  assert.equal(normalizeFirebaseEmail("not-an-email"), null);
  assert.equal(normalizeFirebaseEmail("missing-domain@"), null);
  assert.equal(normalizeFirebaseEmail("first@example.com,second@example.com"), null);
  assert.equal(normalizeFirebaseEmail("first@example.com;second@example.com"), null);
  assert.equal(normalizeFirebaseEmail("first @example.com"), null);
});
