export interface Token {
  index: number;
  value: string;
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\\/]/g, "\\$&");
}

// Find all words beginning with the prefix, e.g. "/" for "/shipit"
export default function parseTokens(
  str: string,
  prefix: string = "/"
): Array<Token> {
  const regex = new RegExp(`(?<!\\w)${escapeRegExp(prefix)}\\w+`, "g");
  const ret = [];

  let match: RegExpExecArray;
  do {
    match = regex.exec(str);
    if (match) {
      // This is probably doable in regex, but screw it...
      // Filter it out so that only tokens that are
      // - at the start of a line
      // - are not inside an <img> tag
      // are valid

      const index = match.index;

      let startIsValid = index === 0;
      if (!startIsValid) {
        const letterBefore = str.charAt(index - 1);
        startIsValid = letterBefore == "\n";
      }

      let endIsValid = index + match[0].length === str.trim().length;
      if (!endIsValid) {
        // If not at the end of the string, check the characters after it
        const letterAfter = str.charAt(index + match[0].length);
        endIsValid = letterAfter == "\n";
      }

      let outsideImageValid = true;
      let imgIdx = str.indexOf("<img", 0);
      while (outsideImageValid && imgIdx > -1) {
        const closingBracket = str.indexOf(">", imgIdx);
        if (closingBracket > -1) {
          if (index > imgIdx && index < closingBracket) {
            outsideImageValid = false;
          }
        }
        imgIdx = str.indexOf("<img", imgIdx + 1);
      }

      if (startIsValid && endIsValid && outsideImageValid) {
        ret.push({
          index: match.index,
          value: match[0].substring(1).trim(),
        });
      }
    }
  } while (match);

  return ret;
}
