import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const styles=readFileSync(new URL("../src/styles.css",import.meta.url),"utf8");
test("modal content has balanced scrollbar gutters",()=>{
  const start=styles.lastIndexOf(".modal-body {");
  assert.notEqual(start,-1);
  const end=styles.indexOf("}",start);
  const rule=styles.slice(start,end+1);
  assert.match(rule,/scrollbar-gutter:stable both-edges/);
  assert.doesNotMatch(rule,/margin-right:-/);
  assert.doesNotMatch(rule,/padding-right:6px/);
});
test("manager lists remain on the shared modal scroll area",()=>{
  const marker="/* Modal content owns vertical scrolling. Manager lists must not create a second scrollbar. */";
  const start=styles.lastIndexOf(marker);
  assert.notEqual(start,-1);
  const rules=styles.slice(start);
  assert.match(rules,/\.modal-body \.business-manager-list,[\s\S]*?overflow:visible/);
  assert.match(rules,/\.modal-body \.category-manager-list,[\s\S]*?overflow:visible/);
  assert.match(rules,/\.modal-body \.users-list,[\s\S]*?overflow:visible/);
});
