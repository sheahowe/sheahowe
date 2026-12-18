#!/usr/bin/env node

import { readFile, writeFile } from 'node:fs/promises';

const FEED_URL = 'https://sheahowe.github.io/rss.xml';
const README_URL = new URL('../README.md', import.meta.url);
const START = '<!-- LATEST_POSTS:START -->';
const END = '<!-- LATEST_POSTS:END -->';
const MAX_POSTS = 3;

function decodeEntities(value) {
  return value
    .replace(/^<!\[CDATA\[([\s\S]*?)\]\]>$/, '$1')
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, num) => String.fromCodePoint(Number(num)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;|&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

function readTag(block, tag) {
  const match = block.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`));
  return match ? decodeEntities(match[1].trim()) : '';
}

function escapeLinkText(value) {
  return value.replace(/([\\\[\]])/g, '\\$1');
}

function formatDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toISOString().slice(0, 10).replaceAll('-', '.');
}

const response = await fetch(FEED_URL, {
  headers: { 'user-agent': 'sheahowe-profile-readme-updater' },
  signal: AbortSignal.timeout(20_000),
});

if (!response.ok) {
  throw new Error(`Could not fetch RSS: ${response.status} ${response.statusText}`);
}

const feed = await response.text();
const posts = [...feed.matchAll(/<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi)]
  .map((match) => ({
    title: readTag(match[1], 'title'),
    link: readTag(match[1], 'link'),
    date: formatDate(readTag(match[1], 'pubDate')),
  }))
  .filter((post) => post.title && post.link)
  .slice(0, MAX_POSTS);

if (posts.length === 0) {
  throw new Error('RSS feed did not contain any posts.');
}

const list = posts
  .map((post) => `- [${escapeLinkText(post.title)}](${post.link})${post.date ? ` · ${post.date}` : ''}`)
  .join('\n');

const readme = await readFile(README_URL, 'utf8');
const startIndex = readme.indexOf(START);
const endIndex = readme.indexOf(END);

if (startIndex === -1 || endIndex === -1 || endIndex < startIndex) {
  throw new Error('Could not find the LATEST_POSTS markers in README.md');
}

const before = readme.slice(0, startIndex + START.length);
const after = readme.slice(endIndex);
const next = `${before}\n${list}\n${after}`;

if (next === readme) {
  console.log('Latest posts are already up to date.');
} else {
  await writeFile(README_URL, next, 'utf8');
  console.log(`Updated ${posts.length} latest posts.`);
}
