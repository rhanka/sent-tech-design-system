import assert from "node:assert/strict";
import { test } from "node:test";
import { subsetTheme } from "./explorer-theme.mjs";

test("keeps selector, order, overrides and nested fallback dependencies",()=>{
  const input = '[data-st-theme="x"]{--st-a:var(--b,var(--c));--b:red;--b:blue;--c:black;--skip:white}'+
    '@media (prefers-color-scheme:dark){:root{--b:var(--d);--d:grey}}';
  const {css,roles} = subsetTheme(input,"var(--st-absent,var(--st-a))");
  assert.deepEqual(roles,["--b","--c","--d","--st-a"]);
  assert.equal(css,input.replace(";--skip:white",""));
});
test("rejects missing essential roles, cycles and unsafe fallback dependencies",()=>{
  for (const value of ["var(--none)","var(--b,var(--st-a))","var(--b,url(x))","image-set('x' 1x)"])
    assert.throws(()=>subsetTheme(":root{--st-a:"+value+";--b:red}","var(--st-a)"),/role|Unsafe/);
  assert.throws(()=>subsetTheme(":root{--b:red}","var(--st-a)"),/Unresolved/);
});
