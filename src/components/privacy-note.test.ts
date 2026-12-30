import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import Home from "@/app/page";
import { PrivacyNote } from "@/components/privacy-note";

/** The words a visitor reads, without the HTML around them. */
const read = (component: () => React.ReactNode) =>
  renderToStaticMarkup(createElement(component))
    .replace(/<[^>]+>/g, " ")
    .replaceAll("&#x27;", "'")
    .replace(/\s+/g, " ");

test("names Groq as the service that gets the text", () => {
  expect(read(PrivacyNote)).toContain("Your text is sent to Groq");
});

test("the page no longer mentions Google or Gemini", () => {
  expect(read(Home)).toContain("Groq");
  expect(read(Home)).not.toMatch(/google|gemini/i);
});

// Nobody has seen Zero Data Retention switched on in the Groq account, so the
// page must describe what Groq may do without it.
test("says how long Groq may keep the text, and does not promise that it never does", () => {
  const note = read(PrivacyNote);
  expect(note).toContain("up to 30 days");
  expect(note).toContain("in the US");
  expect(note).not.toMatch(/zero data retention|never (keeps|stores|saves)/i);
});
