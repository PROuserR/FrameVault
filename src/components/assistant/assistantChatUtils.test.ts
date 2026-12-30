import test from 'node:test';
import assert from 'node:assert/strict';
import {
  consumeNdjsonStream,
  parseInlineMarkdownTokens,
  parseMarkdownBlocks,
} from './assistantChatUtils';

test('parseInlineMarkdownTokens parses bold and inline code segments', () => {
  const tokens = parseInlineMarkdownTokens('Run **ComfyUI** with `/image cat` now');
  assert.deepEqual(tokens, [
    { type: 'text', value: 'Run ' },
    { type: 'bold', value: 'ComfyUI' },
    { type: 'text', value: ' with ' },
    { type: 'code', value: '/image cat' },
    { type: 'text', value: ' now' },
  ]);
});

test('parseMarkdownBlocks groups unordered lists, ordered lists, and paragraphs', () => {
  const blocks = parseMarkdownBlocks(
    ['Intro line', 'second line', '', '- item one', '* item two', '', '1. step a', '2. step b'].join(
      '\n'
    )
  );
  assert.deepEqual(blocks, [
    { type: 'paragraph', text: 'Intro line second line' },
    { type: 'ul', items: ['item one', 'item two'] },
    { type: 'ol', items: ['step a', 'step b'] },
  ]);
});

test('consumeNdjsonStream emits valid JSON events and skips malformed lines', async () => {
  const payload = '{"type":"status","message":"hi"}\nnot-json\n{"type":"delta","text":"ok"}';
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new TextEncoder().encode(payload));
      controller.close();
    },
  });
  const events: Record<string, unknown>[] = [];
  await consumeNdjsonStream(new Response(stream), (ev) => events.push(ev));
  assert.deepEqual(events, [
    { type: 'status', message: 'hi' },
    { type: 'delta', text: 'ok' },
  ]);
});
