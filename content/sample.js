/**
 * Offline stand-in for the Notion database, shaped like Notion API responses.
 * Used by `npm run dev` when NOTION_API_KEY is not set, and by CI.
 * It mirrors the live database as of December 2026; it is never deployed.
 */

const text = (content, extra = {}) => ({
  type: 'text',
  text: { content, link: extra.href ? { url: extra.href } : null },
  annotations: { bold: false, italic: false, strikethrough: false, underline: false, code: false, color: 'default', ...extra.annotations },
  plain_text: content,
  href: extra.href || null,
});

let blockCounter = 0;
const block = (type, body = {}, children) => ({
  object: 'block',
  id: `sample-block-${++blockCounter}`,
  type,
  has_children: Boolean(children?.length),
  [type]: body,
  ...(children ? { children } : {}),
});
const paragraph = (...parts) => block('paragraph', { rich_text: parts.map((p) => (typeof p === 'string' ? text(p) : p)) });
const bullet = (...parts) => block('bulleted_list_item', { rich_text: parts.map((p) => (typeof p === 'string' ? text(p) : p)) });

const row = ({ id, name, slug, group, groupColor = 'default', weight, description, color = '', bgLight = '', bgDark = '', published = true }) => ({
  object: 'page',
  id,
  last_edited_time: '2026-02-04T12:00:00.000Z',
  properties: {
    Name: { type: 'title', title: [text(name)] },
    Slug: { type: 'rich_text', rich_text: slug ? [text(slug)] : [] },
    Group: { type: 'select', select: group ? { name: group, color: groupColor } : null },
    Weight: { type: 'number', number: weight ?? null },
    Description: { type: 'rich_text', rich_text: description ? [text(description)] : [] },
    Color: { type: 'rich_text', rich_text: color ? [text(color)] : [] },
    BgLight: { type: 'rich_text', rich_text: bgLight ? [text(bgLight)] : [] },
    BgDark: { type: 'rich_text', rich_text: bgDark ? [text(bgDark)] : [] },
    Published: { type: 'checkbox', checkbox: published },
  },
});

export const pages = [
  row({ id: '2f87dd6b-6f49-8056-a908-e9556d747680', name: 'Home', slug: 'home', group: 'Core', groupColor: 'gray', weight: 8, description: 'Welcome to my personal space.', color: '#f59e0b', bgLight: '#fef3c7', bgDark: '#1c1917' }),
  row({ id: '2f87dd6b-6f49-80a0-910b-f157ba7d43c5', name: 'About Me', slug: 'about', group: 'Meta', groupColor: 'green', weight: 4, description: 'Who I am, what I do, and why I do it.', color: '#64748b', bgLight: '#f1f5f9', bgDark: '#0f172a' }),
  row({ id: '2fb7dd6b-6f49-808a-8012-c05571b1444e', name: 'Projects', slug: 'projects', group: 'Projects', groupColor: 'red' }),
  row({ id: '2f87dd6b-6f49-8080-b3fd-de2db41bbfcb', name: 'UNESPedia', slug: 'unespedia', group: 'LLM', groupColor: 'purple', weight: 5, description: 'A RAG-based web app that lets you chat with your documents. Built for the Deep Learning course at PPGCC-Unesp.', color: '#10b981', bgLight: '#d1fae5', bgDark: '#022c22' }),
  row({ id: '2f87dd6b-6f49-80fd-b8af-cfe70965e69d', name: 'CombatHeroesLLM', slug: 'combatheroes', group: 'LLM', groupColor: 'purple', weight: 5, description: "An experimental platform to test and benchmark LLM reasoning capabilities, inspired by Joe Dever's Combat Heroes gamebook series.", color: '#10b981', bgLight: '#d1fae5', bgDark: '#022c22' }),
  row({ id: '2f87dd6b-6f49-80b1-bdf3-f0909d9b2246', name: 'Papers', slug: 'papers', group: 'Research', groupColor: 'brown', weight: 4, description: 'My academic publications and research work.', color: '#6366f1', bgLight: '#e0e7ff', bgDark: '#1e1b4b' }),
  row({ id: '2f87dd6b-6f49-80df-88cc-dafa355aed60', name: 'DisGE', slug: 'disge', group: 'Research', groupColor: 'brown', weight: 4, description: 'Dynamic Interactive Structure Grammatical Evolution. A novel approach to evolutionary computation.', color: '#6366f1', bgLight: '#e0e7ff', bgDark: '#1e1b4b' }),
  row({ id: '2f87dd6b-6f49-80c5-8bb9-f3bb406f9b69', name: 'Diffooru', slug: 'diffooru', group: 'Research', groupColor: 'brown', weight: 4, description: 'A text-free, diffusion-powered recommender for image boards. No tags, no titles, no captions: just pixels.', color: '#6366f1', bgLight: '#e0e7ff', bgDark: '#1e1b4b' }),
  row({ id: '2f87dd6b-6f49-807c-a33c-ca3309da1993', name: 'Reitia', slug: 'reitia', group: 'Creative', groupColor: 'yellow', weight: 3, description: 'The Vtuber project. More details coming soon.', color: '#ec4899', bgLight: '#fce7f3', bgDark: '#500724' }),
  row({ id: '2fb7dd6b-6f49-8014-a151-c28886253248', name: 'Todo', slug: 'todo', group: 'Meta', groupColor: 'green', weight: 5, description: 'List of things that were done or need to be done', published: false }),
];

export const blocks = {
  '2f87dd6b-6f49-8056-a908-e9556d747680': [
    paragraph('This is my personal space. '),
    paragraph('Welcome to my personal wiki!'),
    paragraph('Check out my projects:'),
    bullet('[[unespedia]] - RAG-based document chat'),
    bullet('[[combatheroes]] - LLM benchmarking'),
    bullet('[[papers]] - My research publications'),
    paragraph('Learn more [[about]] me.'),
    paragraph(),
    paragraph(),
  ],
  '2fb7dd6b-6f49-8014-a151-c28886253248': [
    block('to_do', { rich_text: [text('This page is private and must never be built.')], checked: false }),
  ],
};
