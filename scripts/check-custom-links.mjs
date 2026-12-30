// Checks the custom-link field used by both the create and edit profile form.
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url, {
  jsx: true,
  alias: { "@": process.cwd() },
});
const { CustomLinksField, hasCustomLinkError } = jiti(
  "../components/forms/fields/CustomLinksField.tsx"
);

function render(link) {
  return renderToStaticMarkup(
    React.createElement(CustomLinksField, { links: [link], onChange: () => {} })
  );
}

const domain = { index: -1, label: "Blog", url: "example.com" };
const html = render(domain);
assert.equal(hasCustomLinkError([domain]), false);
assert.match(html, /type="text" inputMode="url"/);
assert.match(html, /Missing protocol — we&#x27;ll use https\./);
assert.match(html, /aria-describedby="[^"]+"/);

const invalid = { ...domain, url: "https://bad host" };
assert.equal(hasCustomLinkError([invalid]), true);
assert.match(render(invalid), /aria-invalid="true"/);

const unlabelled = { ...domain, label: " " };
assert.equal(hasCustomLinkError([unlabelled]), true);
assert.match(render(unlabelled), /Give this link a name\./);

const full = { ...domain, url: "https://example.com" };
assert.equal(hasCustomLinkError([full]), false);
assert.doesNotMatch(render(full), /Missing protocol/);
console.log("custom links: all checks passed");
