const CONTACT_DETAILS = [
  // Email addresses
  /[^\s@<>()[\],;:]+@[^\s@<>()[\],;:]+\.[a-z]{2,}/gi,
  // Links with http or www, then profile links written without them
  /\b(?:https?:\/\/|www\.)[^\s<>()[\]]+/gi,
  /\b(?:[a-z0-9-]+\.)+(?:com|org|dev|me)\/[^\s<>()[\]]+/gi,
  // Phone numbers: 7 or more digits after a plus, otherwise 9 or more
  /\+\d(?:[ ().-]{0,2}\d){6,14}(?!\w)/g,
  /(?<![\w.,$])\(?\d(?:[ ().-]{0,2}\d){8,14}(?!\w)/g,
];

/**
 * Removes email addresses, phone numbers and links before the text goes to a
 * model. It does not catch names or street addresses. The marker has no
 * letters, so it can never pass the quote check as proof.
 */
export function removeContactDetails(text: string): string {
  return CONTACT_DETAILS.reduce(
    (result, pattern) => result.replace(pattern, "[***]"),
    text,
  );
}
