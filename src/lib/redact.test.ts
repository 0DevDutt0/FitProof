import { describe, expect, test } from "vitest";
import { removeContactDetails } from "@/lib/redact";

describe("removeContactDetails", () => {
  test.each([
    ["Mail jane.doe+jobs@example.co.uk now", "Mail [***] now"],
    ["Mail <jane@example.com>, thanks", "Mail <[***]>, thanks"],
    ["Call +1 (555) 010-9999.", "Call [***]."],
    ["Call (555) 010-9999", "Call [***]"],
    ["Call 555.010.9999", "Call [***]"],
    ["Call +91 98765 43210", "Call [***]"],
    ["Call +65 9123 4567", "Call [***]"],
    ["See https://jane.example/cv?x=1 for more", "See [***] for more"],
    ["See (www.example.com/jane)", "See ([***])"],
    ["linkedin.com/in/jane-doe | Go", "[***] | Go"],
    ["github.com/jane", "[***]"],
  ])("removes contact details: %j", (text, expected) => {
    expect(removeContactDetails(text)).toBe(expected);
  });

  test.each([
    "Acme, 2019-2021",
    "Acme, 2019 – 2021, then 01/2021 - 03/2024",
    "Served 10,000,000 users with 99.95% uptime",
    "Raised $1,500,000 in 2021",
    "Node.js/Express, ASP.NET/C#, Socket.io/Redis, CI/CD",
    "5+ years of C++",
    "Mentored 4 people @ Acme",
  ])("leaves ordinary resume text alone: %j", (text) => {
    expect(removeContactDetails(text)).toBe(text);
  });
});
