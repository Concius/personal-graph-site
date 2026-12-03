import { test } from 'node:test';
import assert from 'node:assert/strict';
import { collectHostedFiles, createContext, extractLinks, renderBlocks, renderRichText, safeUrl } from '../lib/render.js';

const nodes = [
  { id: 'home', name: 'Home', pageId: '11111111-1111-1111-1111-111111111111' },
  { id: 'papers', name: 'Papers', pageId: '22222222-2222-2222-2222-222222222222' },
  { id: 'about', name: 'About Me', pageId: '33333333333333333333333333333333' },
];
const ctx = createContext({ nodes });

const rt = (content, extra = {}) => ({ type: 'text', plain_text: content, text: { content }, annotations: {}, href: null, ...extra });
const block = (type, body, children) => ({ id: `b-${Math.random()}`, type, [type]: body, ...(children ? { children, has_children: true } : {}) });
const para = (...parts) => block('paragraph', { rich_text: parts });

test('wiki links render with the page name and a real URL', () => {
  const html = renderRichText([rt('See [[papers]] and [[about|my story]].')], ctx);
  assert.equal(html, 'See <a href="/papers" class="node-link" data-node="papers">Papers</a> and <a href="/about" class="node-link" data-node="about">my story</a>.');
});

test('wiki links are case-insensitive and unknown ones become plain text', () => {
  assert.match(renderRichText([rt('[[Papers]]')], ctx), /data-node="papers"/);
  assert.equal(renderRichText([rt('[[drafts]]')], ctx), 'drafts');
});

test('the home page links to /', () => {
  assert.match(renderRichText([rt('[[home]]')], ctx), /href="\/"/);
});

test('text is escaped', () => {
  assert.equal(renderRichText([rt('<script>alert(1)</script> & "x"')], ctx), '&lt;script&gt;alert(1)&lt;/script&gt; &amp; &quot;x&quot;');
});

test('javascript: and other unsafe links lose their href', () => {
  assert.equal(safeUrl('javascript:alert(1)'), null);
  assert.equal(safeUrl('data:text/html,hi'), null);
  assert.equal(safeUrl('https://example.com/a?b="c"'), 'https://example.com/a?b=%22c%22');
  const html = renderRichText([rt('click', { href: 'javascript:alert(1)' })], ctx);
  assert.equal(html, 'click');
});

test('quotes in a link cannot break out of the attribute', () => {
  const html = renderRichText([rt('x', { href: 'https://example.com/" onmouseover="alert(1)' })], ctx);
  assert.ok(!html.includes('" onmouseover'), html);
});

test('links to Notion pages become graph links, or plain text when private', () => {
  const internal = renderRichText([rt('my papers', { href: '/22222222222222222222222222222222' })], ctx);
  assert.match(internal, /class="node-link" data-node="papers">my papers</);
  const privatePage = renderRichText([rt('secret', { href: 'https://www.notion.so/Secret-99999999999999999999999999999999' })], ctx);
  assert.equal(privatePage, 'secret');
});

test('page mentions become graph links', () => {
  const mention = { type: 'mention', plain_text: 'About Me', mention: { type: 'page', page: { id: '33333333-3333-3333-3333-333333333333' } }, annotations: {} };
  assert.match(renderRichText([mention], ctx), /data-node="about"/);
});

test('annotations and colours use classes, not inline styles', () => {
  const html = renderRichText([rt('hi', { annotations: { bold: true, color: 'red_background' } })], ctx);
  assert.equal(html, '<span class="bg-red"><strong>hi</strong></span>');
});

test('nested lists and toggles keep their children', () => {
  const { html } = renderBlocks([
    block('bulleted_list_item', { rich_text: [rt('Upload articles')] }, [
      block('bulleted_list_item', { rich_text: [rt('Fencing benchmark')] }),
      block('bulleted_list_item', { rich_text: [rt('GNN vs Transformer')] }),
    ]),
    block('toggle', { rich_text: [rt('More')] }, [para(rt('Hidden text'))]),
  ], ctx);
  assert.equal(html, '<ul><li>Upload articles<ul><li>Fencing benchmark</li><li>GNN vs Transformer</li></ul></li></ul><details><summary>More</summary><p>Hidden text</p></details>');
});

test('consecutive list items of different kinds make separate lists', () => {
  const { html } = renderBlocks([
    block('bulleted_list_item', { rich_text: [rt('a')] }),
    block('numbered_list_item', { rich_text: [rt('b')] }),
  ], ctx);
  assert.equal(html, '<ul><li>a</li></ul><ol><li>b</li></ol>');
});

test('headings get unique, prefixed ids and a table of contents', () => {
  const { html } = renderBlocks([
    block('table_of_contents', {}),
    block('heading_1', { rich_text: [rt('Intro')] }),
    block('heading_2', { rich_text: [rt('Intro')] }),
  ], ctx, { idPrefix: 'papers--' });
  assert.match(html, /<h2 id="papers--intro">Intro<\/h2>/);
  assert.match(html, /<h3 id="papers--intro-2">Intro<\/h3>/);
  assert.match(html, /<nav class="toc" aria-label="Contents"><ul><li class="toc-l1"><a href="#papers--intro">/);
});

test('image captions are escaped into alt text, and Notion files use the downloaded copy', () => {
  const image = block('image', { type: 'file', file: { url: 'https://s3.amazonaws.com/secure.notion-static.com/x.png?X-Amz=1' }, caption: [rt('A "graph" <figure>', { annotations: { bold: true } })] });
  const local = createContext({ nodes, assetUrl: () => '/media/abc.png' });
  const { html } = renderBlocks([image], local);
  assert.match(html, /<img src="\/media\/abc.png" alt="A &quot;graph&quot; &lt;figure&gt;"/);
  assert.deepEqual(collectHostedFiles([image]).map((f) => f.block.id), [image.id]);
});

test('tables render with header cells', () => {
  const table = block('table', { has_column_header: true, has_row_header: false }, [
    block('table_row', { cells: [[rt('Model')], [rt('Recall')]] }),
    block('table_row', { cells: [[rt('LightGCN')], [rt('0.18')]] }),
  ]);
  const { html } = renderBlocks([table], ctx);
  assert.equal(html, '<div class="table-wrap"><table><tr><th scope="col">Model</th><th scope="col">Recall</th></tr><tr><td>LightGCN</td><td>0.18</td></tr></table></div>');
});

test('YouTube videos embed through the privacy-enhanced domain', () => {
  const { html } = renderBlocks([block('video', { type: 'external', external: { url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' }, caption: [] })], ctx);
  assert.match(html, /src="https:\/\/www.youtube-nocookie.com\/embed\/dQw4w9WgXcQ"/);
});

test('extractLinks finds wiki links, mentions, Notion links and link_to_page blocks', () => {
  const links = extractLinks([
    para(rt('[[papers]] and [[nowhere]]')),
    block('bulleted_list_item', { rich_text: [rt('x')] }, [para({ type: 'mention', plain_text: 'About', mention: { type: 'page', page: { id: '33333333-3333-3333-3333-333333333333' } } })]),
    block('link_to_page', { type: 'page_id', page_id: '11111111111111111111111111111111' }),
  ], ctx);
  assert.deepEqual([...links].sort(), ['about', 'home', 'papers']);
});
