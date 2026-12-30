import { describe, expect, test } from "vitest";
import { findQuote } from "@/lib/quotes";

describe("findQuote", () => {
  const resume = `Jane Doe
Backend developer, 1.5 years at Acme

- Built JavaScript dashboards
- Built   REST APIs
  in Java and C++ (10,000 users)
- Won the team’s “Ship It” award`;

  describe("finds text that is really there", () => {
    test("exact text", () => {
      expect(findQuote(resume, "Backend developer")).toBe("Backend developer");
    });

    test("text at the very start and very end", () => {
      expect(findQuote("Go and SQL", "Go")).toBe("Go");
      expect(findQuote("Go and SQL", "SQL")).toBe("SQL");
    });

    test("ignores spacing and line breaks, and returns the original text", () => {
      expect(findQuote(resume, " Built REST APIs in Java ")).toBe(
        "Built   REST APIs\n  in Java",
      );
    });

    test("ignores curly versus straight quote marks", () => {
      expect(findQuote(resume, `the team's "Ship It" award`)).toBe(
        "the team’s “Ship It” award",
      );
      expect(findQuote(`the team's work`, "the team’s work")).toBe(
        "the team's work",
      );
    });

    test("a word that also appears earlier inside a longer word", () => {
      expect(findQuote(resume, "Java")).toBe("Java");
    });

    test("symbols that belong to a skill name", () => {
      expect(findQuote("C++/C# and .NET", "C++")).toBe("C++");
      expect(findQuote("C++/C# and .NET", "C#")).toBe("C#");
      expect(findQuote("C++/C# and .NET", ".NET")).toBe(".NET");
    });

    test("a word next to punctuation", () => {
      expect(findQuote("Python+SQL, Node.js.", "Python")).toBe("Python");
      expect(findQuote("Python+SQL, Node.js.", "Node.js")).toBe("Node.js");
      expect(findQuote("Shipped in 2021.", "2021")).toBe("2021");
    });

    test("letters outside English", () => {
      expect(findQuote("Développeur à Zürich", "Zürich")).toBe("Zürich");
    });
  });

  describe("rejects text that is not there", () => {
    test.each([
      ["invented", "Kubernetes"],
      ["one word changed", "Built REST APIs in Go"],
      ["words left out", "Built APIs"],
      ["two separate parts joined", "Built JavaScript dashboards in Java"],
      ["different capitals", "backend developer"],
      ["longer than the text", `${"Backend developer ".repeat(50)}`],
    ])("%s", (_, quote) => {
      expect(findQuote(resume, quote)).toBeNull();
    });

    test.each([
      ["Built JavaScript apps", "Java"],
      ["Wrote TypeScript", "Script"],
      ["Wrote C++ and C#", "C"],
      ["Développeur", "D"],
      ["Handled 100 calls", "10"],
      ["snake_case", "snake"],
    ])("part of a word: %j does not contain %j", (text, quote) => {
      expect(findQuote(text, quote)).toBeNull();
    });

    test.each([
      ["1.5 years of Go", "5 years of Go"],
      ["Grew revenue 2.5 times", "Grew revenue 2"],
      ["Served 10,000 users", "Served 10"],
      ["Served 10,000 users", "000 users"],
    ])("part of a number: %j does not contain %j", (text, quote) => {
      expect(findQuote(text, quote)).toBeNull();
    });

    test.each(["", "  \n ", "-", "•", "..."])(
      "a quote with no letters or numbers: %j",
      (quote) => {
        expect(findQuote("- Go ... • SQL", quote)).toBeNull();
      },
    );

    test("treats special characters as plain text, not as a pattern", () => {
      expect(findQuote("Built APIs", "B.*s")).toBeNull();
    });
  });
});
