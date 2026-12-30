// Property tests: fast-check generates hostile and malformed input, and each test states a rule that
// must hold for all of it. They live outside test/ because fast-check needs a newer Node than the
// package supports, and `npm test` runs with nothing installed. Run them with `npm run fuzz`.
// A failure prints the seed, the path and the smallest input that breaks the rule.
import assert from 'node:assert/strict';
import { posix } from 'node:path';
import { test } from 'node:test';
import * as fc from 'fast-check';
import {
  LANES, badRouteValue, briefVerifyCommands, judgeCodex, parseFallbacks, redact, safeJudge, selectFallback, unfence, validOpenCodeModel
} from '../bin/cli-run.mjs';
import { validateActivationOwnership } from '../src/activation-ownership.js';
import { formatClassRoute, parseClasses, resolveCapabilityClass, takeClassFlags } from '../src/classes.js';
import { readLevel1Roster } from '../src/level1-roster.js';
import { markdownCell } from '../src/markdown.js';

const numRuns = Number(process.env.FUZZ_RUNS || 2000);
if (!Number.isInteger(numRuns) || numRuns < 1) throw new Error('FUZZ_RUNS must be a positive integer');
// Await every call: assert settles after the test body, so an unawaited failure would print a tick.
const check = async (...args) => {
  const predicate = args.pop();
  await fc.assert(fc.property(...args, predicate), { numRuns });
};

const text = fc.string({ unit: 'binary', maxLength: 200 });
const pick = (...values) => fc.constantFrom(...values);
const lane = pick(...LANES);

test('a Markdown table cell never ends its row or opens another column', async () => {
  const cell = fc.array(fc.oneof(text, pick('|', '\\', '\n', '\r\n'))).map((parts) => parts.join(''));
  await check(cell, (value) => {
    const out = markdownCell(value);
    assert.ok(!out.includes('\n'));
    // An escaped pipe has an odd number of backslashes in front of it.
    for (const match of out.matchAll(/(\\*)\|/g)) assert.equal(match[1].length % 2, 1);
  });
});

test('an accepted model or effort value cannot become a flag or leave a quoted string', async () => {
  const near = fc.string({ unit: pick('a', '9', '-', '/', '.', ':', '@', '"', "'", ' ', '\n', '\0', '='), maxLength: 80 });
  await check(fc.oneof(near, text, fc.jsonValue()), (value) => {
    if (badRouteValue('model', value) === null) assert.doesNotMatch(value, /^-|["'\s\p{Cc}=]/u);
    if (validOpenCodeModel(value)) assert.doesNotMatch(value, /^-|\/-|["'\s\p{Cc}=]/u);
  });
});

// Shapes close to each vendor's success envelope, with any field replaced by arbitrary JSON.
const junk = fc.oneof(fc.jsonValue(), pick('success', 'end_turn', 'SUCCESS', 'completed', 'stop', ' ', ''));
const stats = fc.record({ models: fc.oneof(junk, fc.dictionary(fc.string(), fc.record({ api: fc.oneof(junk, fc.record({ totalErrors: junk })) }))) });
const result = fc.record({
  type: fc.oneof(pick('result'), junk), subtype: fc.oneof(pick('success'), junk), is_error: fc.oneof(pick(false), junk),
  result: junk, errors: junk, error: junk, stop_reason: junk, stopReason: junk, text: junk, terminal_reason: junk,
  stats: fc.oneof(stats, junk)
}, { requiredKeys: [] });
const part = fc.record({ type: pick('step-start', 'text', 'step-finish'), text: junk, reason: junk, messageID: junk }, { requiredKeys: [] });
const event = fc.oneof(result, fc.record({
  type: pick('turn.completed', 'step_start', 'text', 'step_finish', 'error'), event: pick('result'),
  result: fc.oneof(junk, fc.record({ status: junk, response: junk })), part: fc.oneof(part, junk), error: junk
}, { requiredKeys: [] }));
const output = fc.oneof(
  text, fc.json(), event.map((value) => JSON.stringify(value)), fc.array(event).map((list) => JSON.stringify(list)),
  fc.array(fc.oneof(event.map((value) => JSON.stringify(value)), text)).map((lines) => lines.join('\n'))
);

test('no vendor output crashes a judge, and a pass always carries an answer', async () => {
  await check(lane, fc.integer({ min: 0, max: 255 }), output, text, (name, rc, out, err) => {
    // Codex answers in a file, so its judge gets arbitrary text for the contents.
    const verdict = name === 'codex' ? judgeCodex(rc, out, err, err) : safeJudge(name, rc, out, err);
    assert.notEqual(verdict.reason, 'judge_raised', verdict.detail);
    // Success and an answer must arrive together: neither may appear without the other.
    assert.equal(verdict.reason === 'ok', typeof verdict.text === 'string' && verdict.text.trim() !== '');
  });
});

test('a recognised key is redacted whatever surrounds it', async () => {
  const body = fc.string({ unit: pick(...'abcXYZ0189_-'), minLength: 16, maxLength: 48 });
  await check(text, pick('sk-', 'xai-', 'ghp_', 'AIza'), body, text, (before, prefix, tail, after) => {
    assert.ok(!redact(before + prefix + tail + after).includes(prefix + tail));
  });
});

const entry = fc.oneof(fc.jsonValue(), fc.record({
  lane: fc.oneof(lane, text), pool: fc.oneof(pick('a', 'b', 'c'), text), model: fc.oneof(pick('lane-default', 'deep', 'fast'), fc.jsonValue()),
  effort: fc.oneof(pick('low', 'high', null), fc.jsonValue())
}, { requiredKeys: [] }));

test('a fallback never reuses a spent pool or an attempted, disabled or missing CLI', async () => {
  const lanes = fc.uniqueArray(lane);
  await check(fc.array(entry), lane, fc.uniqueArray(pick('a', 'b', 'c')), lanes, lanes, lanes, (chain, from, spent, tried, enabled, installed) => {
    const { next } = selectFallback({ lanes: { [from]: chain } }, from, new Set(spent), {
      installed: (name) => installed.includes(name), enabled, attempted: new Set(tried)
    });
    if (!next) return;
    assert.ok(!spent.includes(next.pool) && !tried.includes(next.lane));
    assert.ok(enabled.includes(next.lane) && installed.includes(next.lane));
    assert.notEqual(next.lane, 'opencode');
  });
});

test('a class route only picks a client cleared for that data and access', async () => {
  const list = fc.uniqueArray(lane);
  const eligibility = fc.record({ public: list, private: list, read: list, write: list });
  const pin = fc.oneof(pick('provider/model', undefined), text);
  const dataClass = pick('public', 'private', undefined);
  await check(fc.array(entry), eligibility, dataClass, fc.boolean(), pin, (fast, allowed, data, write, openCodePin) => {
    const route = resolveCapabilityClass({ classes: { fast }, eligibility: allowed }, {
      name: 'fast', data, write, openCodePin, installed: () => true
    });
    JSON.parse(formatClassRoute(route, true));
    if (!route.lane) return;
    // Leaving the data class out must mean private.
    assert.ok(allowed[data ?? 'private'].includes(route.lane));
    assert.ok(allowed[write ? 'write' : 'read'].includes(route.lane));
    if (route.lane === 'opencode') assert.equal(data, 'public');
  });
});

test('class flags treat data as private unless --data public was given', async () => {
  const word = fc.oneof(pick('--class', 'fast', 'swarm', '--data', 'public', 'private', '--write', '--json'), text);
  const valid = fc.shuffledSubarray([['--class', 'fast'], ['--data', 'public'], ['--data', 'private'], ['--write']]).map((list) => list.flat());
  await check(fc.oneof(valid, fc.array(word, { maxLength: 7 })), (args) => {
    let flags;
    try { flags = takeClassFlags(args); } catch (error) { assert.equal(error.constructor, Error); return; }
    if (!flags) return;
    assert.equal(flags.data, args.some((arg, i) => arg === '--data' && args[i + 1] === 'public') ? 'public' : 'private');
    assert.equal(flags.write, args.includes('--write'));
  });
});

test('configuration parsers accept a usable shape, return null or report bad JSON', async () => {
  const list = fc.oneof(fc.array(fc.string()), fc.jsonValue());
  const config = fc.record({
    classes: fc.oneof(fc.dictionary(fc.string(), list), fc.jsonValue()), lanes: fc.jsonValue(), pools: fc.jsonValue(),
    eligibility: fc.record({ public: list, private: list, read: list, write: list }, { requiredKeys: [] })
  }, { requiredKeys: [] });
  await check(fc.oneof(text, fc.json(), config.map((value) => JSON.stringify(value))), (raw) => {
    for (const [parse, key] of [[parseClasses, 'classes'], [parseFallbacks, 'lanes']]) {
      try {
        const parsed = parse(raw);
        if (parsed !== null) assert.ok(parsed[key] && typeof parsed[key] === 'object' && !Array.isArray(parsed[key]));
      } catch (error) { assert.ok(error instanceof SyntaxError, error); }
    }
  });
});

test('verify commands come only from the verify section, one line each', async () => {
  const line = fc.oneof(text, pick('## Verify commands', '**Verify commands.**', '```', '~~~', '$ npm test', 'none', '<command>', '# End'));
  await check(fc.array(line, { maxLength: 20 }), (lines) => {
    const brief = lines.join('\n');
    const commands = briefVerifyCommands(brief);
    if (!/^(##\s+Verify commands\s*|\*\*Verify commands\.\*\*\s*)$/m.test(brief)) assert.deepEqual(commands, []);
    for (const command of commands) {
      assert.ok(command.trim() && !command.includes('\n'));
      assert.doesNotMatch(command, /^(```|~~~)/);
    }
  });
});

test('commands before the heading, after the next heading or in a fence are never returned', async () => {
  const lines = (label) => fc.array(fc.nat({ max: 99 }).map((n) => `${label} ${n}`), { maxLength: 5 });
  const heading = pick('## Verify commands', '**Verify commands.**');
  const end = pick('# End', '## Next', '**Next.**');
  await check(lines('before'), heading, lines('run'), lines('fenced'), lines('run'), end, lines('after'), (before, start, a, fenced, b, stop, after) => {
    const brief = [...before, start, ...a, '```', ...fenced, '```', ...b, stop, ...after].join('\n');
    assert.deepEqual(briefVerifyCommands(brief), [...a, ...b]);
  });
});

test('one JSON fence unwraps to the same JSON', async () => {
  await check(fc.jsonValue(), pick('', 'json', 'JSON'), pick('\n', '\r\n'), (value, tag, newline) => {
    const json = JSON.stringify(value);
    assert.equal(unfence('```' + tag + newline + json + newline + '```'), json);
  });
});

test('a model list is refused cleanly or yields plain IDs, and never grants coverage by itself', async () => {
  const id = fc.oneof(pick('gpt-6', 'opus', 'a/b', '../x', '--flag'), text);
  const row = fc.oneof(fc.jsonValue(), fc.record({
    id, slug: id, model: id, hidden: fc.oneof(fc.boolean(), fc.jsonValue()), visibility: pick('list', 'hide'),
    access: pick('included', 'metered', 'unknown', 'other'), metered: fc.oneof(fc.boolean(), fc.jsonValue()),
    efforts: fc.oneof(fc.array(pick('low', 'high', 'odd')), fc.jsonValue()), tier: pick('fast', 'deep', 'other')
  }, { requiredKeys: [] }));
  const harness = pick('claude-code', 'codex', 'agy', 'hermes', 'grok');
  const file = fc.oneof(
    fc.uint8Array().map((bytes) => Buffer.from(bytes)), fc.json().map((raw) => Buffer.from(raw)),
    fc.record({ harness, models: fc.array(row, { maxLength: 4 }) }).map((value) => Buffer.from(JSON.stringify(value))),
    fc.array(row, { maxLength: 4 }).map((value) => Buffer.from(JSON.stringify({ models: value })))
  );
  await check(harness, file, (name, roster) => {
    let rows;
    try { rows = readLevel1Roster(name, { roster, included: undefined, metered: undefined }); }
    catch (error) { assert.match(error.message, /^Level 1 roster: /); return; }
    for (const model of rows) {
      assert.match(model.id, /^[A-Za-z0-9][A-Za-z0-9._/-]*$/);
      assert.ok(!model.id.includes('..'));
      assert.notEqual(model.access, 'included');
    }
  });
});

test('a recorded activation path stays inside the project', async () => {
  const segment = pick('..', '.', '', 'a', '.claude', 'C:', '\\', '\0', 'settings.json');
  const key = fc.oneof(text, fc.array(segment, { maxLength: 6 }).map((parts) => '[project] ' + parts.join('/')));
  const good = { kind: 'mcp', created: false, key: 'mcpServers', servers: {}, hadKey: false };
  await check(key, fc.oneof(pick(good), fc.jsonValue()), (name, ownership) => {
    if (validateActivationOwnership(name, ownership) !== null) return;
    const target = posix.resolve('/project', name.slice('[project] '.length));
    assert.ok(target.startsWith('/project/'), target);
    assert.doesNotMatch(name, /[\\:]/);
  });
});
