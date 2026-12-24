// Checks the repo's Markdown against the docs pattern in AGENTS.md:
//   1. Every code block in a feature README follows a line like
//      From `todos.service.ts`:
//      and matches that file as one continuous run of lines (indentation
//      and blank lines ignored). A `// ...` line inside the block marks a gap.
//   2. `docs/` and `concepts/` hold no source code. `concepts/` may hold a
//      short made-up example whose fence is labelled `illustration`.
//   3. Relative links point at files that exist, and `#anchors` at headings
//      that exist.
// Run with `pnpm docs:check`. Exits 1 and lists every problem it finds.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const skipDirs = new Set([
  'node_modules',
  'dist',
  'dist-dev',
  '.git',
  '.turbo',
  '.output',
  '.tanstack',
  '.claude',
  'test-results',
  'playwright-report',
]);
const codeLabels = new Set([
  'ts',
  'typescript',
  'tsx',
  'js',
  'javascript',
  'jsx',
  'mjs',
  'sql',
]);
const gapLine = /^(\/\/|--) \.\.\.$/;
const sourceLine = /^From `([^`]+)`:\s*$/;

const problems = [];
const report = (file, line, message) =>
  problems.push(
    `${relative(root, file).split(sep).join('/')}:${line}  ${message}`,
  );

function markdownFiles(dir) {
  const found = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!skipDirs.has(entry.name))
        found.push(...markdownFiles(join(dir, entry.name)));
    } else if (entry.name.endsWith('.md')) {
      found.push(join(dir, entry.name));
    }
  }
  return found;
}

// Splits a Markdown file into fenced blocks and the prose lines around them.
function parse(text) {
  const lines = text.split(/\r?\n/);
  const fences = [];
  const prose = [];
  for (let i = 0; i < lines.length; i++) {
    const open = /^(\s*)(`{3,}|~{3,})\s*([^\s`]*)(.*)$/.exec(lines[i]);
    if (!open) {
      prose.push({ text: lines[i], line: i + 1 });
      continue;
    }
    const [, , marker, label, rest] = open;
    const close = new RegExp(`^\\s*${marker[0]}{${marker.length},}\\s*$`);
    const start = i;
    const body = [];
    for (i++; i < lines.length && !close.test(lines[i]); i++)
      body.push(lines[i]);
    fences.push({
      line: start + 1,
      label: label.toLowerCase(),
      info: `${label} ${rest}`.toLowerCase(),
      body,
      before: lines.slice(0, start).findLast((l) => l.trim() !== '') ?? '',
    });
  }
  return { fences, prose };
}

// GitHub's heading anchors: lowercase, punctuation dropped, spaces to dashes,
// and a -1, -2 suffix for repeats.
function anchors(prose) {
  const seen = new Map();
  const result = new Set();
  for (const { text } of prose) {
    const heading = /^#{1,6}\s+(.*?)\s*#*\s*$/.exec(text);
    if (!heading) continue;
    const slug = heading[1]
      .toLowerCase()
      .replace(/[^\p{L}\p{N} _-]/gu, '')
      .replace(/ /g, '-');
    const count = seen.get(slug) ?? 0;
    seen.set(slug, count + 1);
    result.add(count === 0 ? slug : `${slug}-${count}`);
  }
  return result;
}

const normalize = (lines) => lines.map((l) => l.trim()).filter((l) => l !== '');

// True when every segment (split at `// ...`) is one continuous run of
// source lines, and the segments appear in order.
function snippetMatches(snippet, source) {
  const segments = [[]];
  for (const l of normalize(snippet)) {
    if (gapLine.test(l)) segments.push([]);
    else segments.at(-1).push(l);
  }
  const lines = normalize(source);
  let from = 0;
  for (const segment of segments.filter((s) => s.length > 0)) {
    let at = -1;
    for (let i = from; i + segment.length <= lines.length; i++) {
      if (segment.every((l, j) => lines[i + j] === l)) {
        at = i;
        break;
      }
    }
    if (at === -1) return false;
    from = at + segment.length;
  }
  return true;
}

const parsed = new Map();
const parsedFile = (file) => {
  if (!parsed.has(file)) parsed.set(file, parse(readFileSync(file, 'utf8')));
  return parsed.get(file);
};

const files = markdownFiles(root);
for (const file of files) {
  const { fences, prose } = parsedFile(file);
  const area = relative(root, file).split(sep)[0];
  const isDocsOrConcepts = area === 'docs' || area === 'concepts';

  for (const fence of fences) {
    if (!codeLabels.has(fence.label)) continue;
    if (isDocsOrConcepts) {
      if (!(area === 'concepts' && /\billustration\b/.test(fence.info))) {
        report(
          file,
          fence.line,
          `source code belongs in the feature's README, not in ${area}/` +
            (area === 'concepts'
              ? " (label a made-up example 'illustration')"
              : ''),
        );
      }
      continue;
    }
    const from = sourceLine.exec(fence.before.trim());
    if (!from) {
      report(
        file,
        fence.line,
        'code block needs a "From `<file>`:" line before it',
      );
      continue;
    }
    const target = [
      resolve(dirname(file), from[1]),
      resolve(root, from[1]),
    ].find((p) => existsSync(p) && statSync(p).isFile());
    if (!target) {
      report(file, fence.line, `source file not found: ${from[1]}`);
    } else if (
      !snippetMatches(fence.body, readFileSync(target, 'utf8').split(/\r?\n/))
    ) {
      report(file, fence.line, `snippet no longer matches ${from[1]}`);
    }
  }

  for (const { text, line } of prose) {
    const withoutCode = text.replace(/`[^`]*`/g, '');
    for (const [, href] of withoutCode.matchAll(
      /\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g,
    )) {
      if (/^[a-z][a-z0-9+.-]*:/i.test(href)) continue; // https:, mailto:
      const [path, anchor] = href.split('#');
      const target = path
        ? resolve(dirname(file), decodeURIComponent(path))
        : file;
      if (!existsSync(target)) {
        report(file, line, `broken link: ${href}`);
        continue;
      }
      if (!anchor) continue;
      if (!target.endsWith('.md')) {
        report(file, line, `anchor on a non-Markdown file: ${href}`);
      } else if (!anchors(parsedFile(target).prose).has(anchor)) {
        report(file, line, `no heading for anchor: ${href}`);
      }
    }
  }
}

if (problems.length > 0) {
  console.error(`docs:check found ${problems.length} problem(s):\n`);
  for (const p of problems) console.error(`  ${p}`);
  process.exit(1);
}
console.log(`docs:check: ${files.length} Markdown files OK`);
