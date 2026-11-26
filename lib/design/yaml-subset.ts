/**
 * The restricted YAML that DESIGN.md's front matter uses (015 research R3): nested maps
 * by 2-space indentation, quoted or bare string scalars, numbers and `#` comments. Lists,
 * anchors, aliases, flow collections and block strings are refused with a line number,
 * so the design check needs no YAML dependency.
 */
export type YamlValue = string | number | YamlMap;
export type YamlMap = { [key: string]: YamlValue };

export class YamlSubsetError extends Error {
  constructor(
    message: string,
    readonly line: number,
  ) {
    super(`line ${line}: ${message}`);
  }
}

/** Removes a trailing comment that isn't inside quotes. */
function stripComment(text: string): string {
  let quote: string | null = null;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quote) {
      if (c === quote) quote = null;
    } else if (c === '"' || c === "'") quote = c;
    else if (c === "#" && (i === 0 || /\s/.test(text[i - 1])))
      return text.slice(0, i);
  }
  return text;
}

function scalar(raw: string, line: number): string | number {
  const v = raw.trim();
  const first = v[0];
  if (first === '"' || first === "'") {
    if (v.length < 2 || v[v.length - 1] !== first)
      throw new YamlSubsetError("unterminated quoted string", line);
    return v.slice(1, -1);
  }
  if (first === "&")
    throw new YamlSubsetError("anchors aren't supported", line);
  if (first === "*")
    throw new YamlSubsetError("aliases aren't supported", line);
  if (first === "{" || first === "[")
    throw new YamlSubsetError(
      "flow collections aren't supported; use nested maps",
      line,
    );
  if (first === "|" || first === ">")
    throw new YamlSubsetError("block strings aren't supported", line);
  if (/^-?\d+(\.\d+)?$/.test(v)) return Number(v);
  return v;
}

/**
 * Parses the subset. When `lines` is given, it is filled with the 1-based line of every
 * key, by dotted path (`colors.surface.card`).
 */
export function parseYamlSubset(
  text: string,
  lines?: Map<string, number>,
): YamlMap {
  const root: YamlMap = {};
  // Each open map with the indentation of its keys; a key without a value opens a child.
  const stack: { indent: number; map: YamlMap; path: string }[] = [
    { indent: 0, map: root, path: "" },
  ];
  let pending: {
    key: string;
    parent: YamlMap;
    indent: number;
    line: number;
    path: string;
  } | null = null;
  const rows = text.split("\n");
  for (let i = 0; i < rows.length; i++) {
    const n = i + 1;
    const raw = rows[i];
    if (/^\s*\t/.test(raw) || /^\t/.test(raw))
      throw new YamlSubsetError("tabs aren't allowed; indent with 2 spaces", n);
    const content = stripComment(raw).replace(/\s+$/, "");
    if (!content.trim()) continue;
    const indent = content.length - content.trimStart().length;
    if (indent % 2 !== 0)
      throw new YamlSubsetError("indent with multiples of 2 spaces", n);
    const body = content.trim();
    if (body.startsWith("- ") || body === "-")
      throw new YamlSubsetError("lists aren't supported; use nested maps", n);
    const m = /^([A-Za-z0-9_.-]+|"[^"]+"|'[^']+'):(?:\s+(.*))?$/.exec(body);
    if (!m)
      throw new YamlSubsetError(`expected "key: value", got "${body}"`, n);
    const key = m[1].replace(/^["']|["']$/g, "");
    const value = m[2];

    if (pending) {
      if (indent === pending.indent + 2) {
        const child: YamlMap = {};
        pending.parent[pending.key] = child;
        stack.push({ indent, map: child, path: pending.path });
      } else if (indent > pending.indent) {
        throw new YamlSubsetError("indent with multiples of 2 spaces", n);
      } else {
        throw new YamlSubsetError(
          `"${pending.key}" has no value and no nested keys`,
          pending.line,
        );
      }
      pending = null;
    }
    while (stack.length > 1 && indent < stack[stack.length - 1].indent)
      stack.pop();
    const top = stack[stack.length - 1];
    if (indent !== top.indent)
      throw new YamlSubsetError(
        "unexpected indentation (a key that already has a value can't have nested keys)",
        n,
      );
    if (Object.prototype.hasOwnProperty.call(top.map, key))
      throw new YamlSubsetError(`duplicate key "${key}"`, n);
    const path = top.path ? `${top.path}.${key}` : key;
    lines?.set(path, n);
    if (value === undefined || value === "") {
      top.map[key] = {};
      pending = { key, parent: top.map, indent, line: n, path };
    } else {
      top.map[key] = scalar(value, n);
    }
  }
  if (pending)
    throw new YamlSubsetError(
      `"${pending.key}" has no value and no nested keys`,
      pending.line,
    );
  return root;
}
