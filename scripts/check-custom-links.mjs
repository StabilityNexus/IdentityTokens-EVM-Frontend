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

function render(link, savedLinks = []) {
  return renderToStaticMarkup(
    React.createElement(CustomLinksField, {
      links: [link],
      savedLinks,
      onChange: () => {},
    })
  );
}

const domain = { index: -1, label: "Blog", url: "example.com" };
const html = render(domain);
assert.equal(hasCustomLinkError([domain]), false);
assert.match(html, /type="text" inputMode="url"/);
assert.match(html, /Missing protocol — we&#x27;ll use https\./);
assert.match(html, /aria-describedby="[^"]+"/);

const full = { ...domain, url: "https://example.com" };
assert.equal(hasCustomLinkError([full]), false);
assert.doesNotMatch(render(full), /Missing protocol/);
// The warning reflects whether a saved URL will actually be rewritten.
const saved = [{ label: "Blog", url: "example.com" }];
const legacy = { ...domain, index: 0 };
assert.match(render(legacy, saved), /This saved link will remain unchanged/);
assert.doesNotMatch(render(legacy, saved), /we&#x27;ll use https/);
assert.match(
  render({ ...legacy, url: "other.example" }, saved),
  /we&#x27;ll use https/
);

// Reject new non-HTTP schemes, while allowing unchanged legacy rows and host:port.
for (const url of [
  "mailto:person@example.com",
  "ftp://example.com/file",
  "javascript:alert(1)",
]) {
  const row = { ...domain, url };
  assert.equal(hasCustomLinkError([row]), true, url);
  assert.match(render(row), /Use an http or https URL/);
  const savedRow = { ...row, index: 0 };
  assert.equal(
    hasCustomLinkError([savedRow], [{ label: "Blog", url }]),
    false,
    url
  );
}
const hostPort = { ...domain, url: "example.com:8080" };
assert.equal(hasCustomLinkError([hostPort]), false);
assert.match(render(hostPort), /we&#x27;ll use https/);

console.log("custom links: all checks passed");
