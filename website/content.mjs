import { marked } from 'marked';
import sanitizeHtml from 'sanitize-html';
import GithubSlugger from 'github-slugger';
import { statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {validVersion} from './assets/releases.js';

export const origin = 'https://model-orchestrator.aunysillyme.dev';
export const repository = 'https://github.com/aunysillyme/model-orchestrator';
export const pages = new Map([
  ['README.md', 'overview'], ['docs/README.md', 'guides'], ['bin/README.md', 'commands'],
  ['proof/README.md', 'proof'], ['CHANGELOG.md', 'changelog'],
  ...['install', 'how-it-routes', 'guarantees', 'companions', 'catalog', 'part-1-beginner',
    'part-2-intermediate', 'part-3-advanced', 'security-review-history'].map(name => [`docs/${name}.md`, name]),
]);
export const escape = value => String(value).replace(/[&<>"']/g, char => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[char]));
export const semver = validVersion;

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
function isRepoDirectory(file) {
  try { return statSync(path.join(root, file)).isDirectory(); } catch { return file.endsWith('/'); }
}

export function populateLanding(template, version, releases) {
  return template.replace('{{VERSION}}', () => version).replace('{{RELEASES}}', () => releases);
}

export function releaseEntries(markdown) {
  const headings = [...markdown.matchAll(/^## \[([^\]]+)\](?:[ \t]+-[ \t]+(\d{4}-\d{2}-\d{2}))?[^\r\n]*$/gm)];
  return headings.flatMap((match, index) => semver(match[1]) ? [{
    version: match[1], date: match[2] || '',
    markdown: markdown.slice(match.index + match[0].length, headings[index + 1]?.index ?? markdown.length).replace(/^\[[^\]]+\]:.*$/gm, '').trim(),
  }] : []);
}

export function rewriteUrl(href, source, image = false, mirror = null) {
  if (!href || href.startsWith('#') || /^[a-z][a-z\d+.-]*:/i.test(href) || href.startsWith('//')) return href;
  if (mirror && href.startsWith('/')) return `${origin}${href}`;
  const [file, fragment] = href.split('#');
  const normalized = path.posix.normalize(path.posix.join(path.posix.dirname(source), file));
  const isDir = (mirror ? mirror.isDirectory(normalized) : isRepoDirectory(normalized)) || file.endsWith('/');
  const trailing = isDir && !normalized.endsWith('/') ? '/' : '';
  const suffix = fragment ? `#${fragment}` : '';
  if (mirror) {
    if (pages.has(normalized)) return `${origin}/docs/${pages.get(normalized)}/${suffix}`;
    const kind = image ? 'raw' : isDir ? 'tree' : 'blob';
    return `${repository}/${kind}/${mirror.commit}/${normalized}${trailing}${suffix}`;
  }
  if (!image && pages.has(normalized)) return `/docs/${pages.get(normalized)}/${suffix}`;
  const htmlKind = isDir ? 'tree' : 'blob';
  return `${image ? 'https://raw.githubusercontent.com/aunysillyme/model-orchestrator/main' : `${repository}/${htmlKind}/main`}/${normalized}${trailing}${suffix}`;
}

export function renderMarkdown(markdown, source) {
  const slugger = new GithubSlugger();
  const renderer = new marked.Renderer();
  renderer.html = ({text}) => escape(text);
  renderer.image = function (token) {
    if (source === 'README.md' && token.href === 'docs/router-trailer.gif') {
      // Prefer H.264 so WebKit loops past the final frame.
      return `<video class="routing-loop" controls muted loop playsinline preload="none" width="960" height="540" poster="/assets/router-trailer-loop-poster.jpg" aria-label="${escape(token.text)}"><source src="/assets/router-trailer-loop.mp4" type="video/mp4"><source src="/assets/router-trailer-loop.webm" type="video/webm">${escape(token.text)}</video>`;
    }
    return marked.Renderer.prototype.image.call(this, token);
  };
  renderer.heading = function ({ tokens, depth }) {
    const text = this.parser.parseInline(tokens);
    const id = slugger.slug(sanitizeHtml(text, {allowedTags: [], allowedAttributes: {}}));
    return `<h${depth} id="${escape(id)}">${text}</h${depth}>\n`;
  };
  return sanitizeHtml(marked.parse(markdown, {renderer, gfm: true}), {
    allowedTags: [...sanitizeHtml.defaults.allowedTags, 'img', 'details', 'summary', 'del', 'video', 'source'],
    allowedAttributes: {
      a: ['href', 'target', 'rel', 'id'], img: ['src', 'alt', 'width', 'height', 'loading'],
      '*': ['id'], code: ['class'], pre: ['tabindex', 'role', 'aria-label'],
      video: ['class', 'controls', 'muted', 'loop', 'playsinline', 'preload', 'width', 'height', 'poster', 'aria-label'],
      source: ['src', 'type'],
    },
    allowedSchemes: ['http', 'https', 'mailto'],
    allowProtocolRelative: false,
    transformTags: {
      pre: (_tag, attributes) => ({tagName: 'pre', attribs: {...attributes, tabindex: '0', role: 'group', 'aria-label': 'Code example'}}),
      a: (_tag, attributes) => {
        const href = rewriteUrl(attributes.href, source);
        const external = /^https?:\/\//i.test(href || '');
        return {tagName: 'a', attribs: {...attributes, href, ...(external ? {target: '_blank', rel: 'noopener noreferrer'} : {target: '', rel: ''})}};
      },
      img: (_tag, attributes) => ({tagName: 'img', attribs: {...attributes, src: rewriteUrl(attributes.src, source, true), loading: 'lazy'}}),
    },
  });
}

const landingDescription = 'Open-source model router for Claude Code, Codex and Gemini (via Antigravity CLI): routing rules, 8 subagents, hooks and an aunx CLI runner. Install via npx (MIT).';

function buildJsonLd(route, title, version) {
  const graph = [
    {
      "@type": "SoftwareSourceCode",
      "@id": `${origin}/#source`,
      "name": "model-orchestrator",
      "description": landingDescription,
      "url": `${origin}/`,
      "codeRepository": repository,
      "programmingLanguage": "JavaScript",
      "runtimePlatform": "Node.js",
      "version": version,
      "license": "https://spdx.org/licenses/MIT.html",
      "author": { "@id": "https://aunysillyme.dev/#person" },
      "sameAs": [
        repository,
        "https://www.npmjs.com/package/model-orchestrator"
      ]
    },
    {
      "@type": "SoftwareApplication",
      "@id": `${origin}/#software`,
      "name": "Model Orchestrator",
      "description": landingDescription,
      "url": `${origin}/`,
      "applicationCategory": "DeveloperApplication",
      "operatingSystem": "macOS, Linux, Windows",
      "softwareRequirements": "Node.js 18+",
      "softwareVersion": version,
      "isAccessibleForFree": true,
      "license": "https://spdx.org/licenses/MIT.html",
      "offers": { "@type": "Offer", "price": "0", "priceCurrency": "USD" },
      "author": { "@id": "https://aunysillyme.dev/#person" },
      "sameAs": [
        repository,
        "https://www.npmjs.com/package/model-orchestrator"
      ]
    },
    {
      "@type": "Person",
      "@id": "https://aunysillyme.dev/#person",
      "name": "Auny Hossain",
      "alternateName": ["Auny", "AunySillyMe"],
      "url": "https://aunysillyme.dev/",
      "worksFor": {
        "@type": "Organization",
        "@id": "https://www.aunysillyme.com/#organization",
        "name": "AunySillyMe",
        "legalName": "Auny LLC",
        "url": "https://aunysillyme.com/"
      },
      "sameAs": [
        "https://www.aunysillyme.com/#person",
        "https://aunysillyme.com/",
        "https://www.aunysillyme.com/",
        "https://github.com/aunysillyme",
        "https://github.com/aunysillyme-dev",
        "https://www.npmjs.com/~aunysillyme",
        "https://x.com/AunySillyMe"
      ]
    }
  ];
  if (route.startsWith('/docs/')) {
    graph.push({
      "@type": "BreadcrumbList",
      "@id": `${origin}${route}#breadcrumb`,
      "itemListElement": [
        { "@type": "ListItem", "position": 1, "name": "Home", "item": "https://aunysillyme.dev/" },
        { "@type": "ListItem", "position": 2, "name": "Model Orchestrator", "item": `${origin}/` },
        { "@type": "ListItem", "position": 3, "name": title.replace(/\s*\|\s*Model Orchestrator$/, ''), "item": `${origin}${route}` }
      ]
    });
  }
  return JSON.stringify({ "@context": "https://schema.org", "@graph": graph });
}

export function documentHtml({version, title, description, route, body, discovery = true}) {
  const socialImage = `${origin}/assets/social-preview.png`;
  const socialAlt = 'Model-orchestrator: the right model for the right job. Dark green repository card with Auny’s avatar and a three-tone green border.';
  const jsonLd = buildJsonLd(route, title, version);
  return `<!doctype html><html lang="en"><head><!-- Google tag (gtag.js) -->
<script async src="https://www.googletagmanager.com/gtag/js?id=G-HK1CE993HY"></script>
<script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','G-HK1CE993HY');</script>
<script>window.si=window.si||function(){(window.siq=window.siq||[]).push(arguments);};</script>
<script defer src="/_vercel/speed-insights/script.js"></script>
<script type="application/ld+json">\n${jsonLd}\n</script>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="dark">
<meta name="is-agentic-site-type" content="app">
<title>${escape(title)}</title><meta name="description" content="${escape(description)}">
${discovery ? `<link rel="describedby" href="${origin}/llms.txt"><link rel="alternate" type="text/markdown" href="${origin}${route}index.md"><link rel="sitemap" type="application/xml" href="${origin}/sitemap.xml">` : '<meta name="robots" content="noindex">'}
<link rel="canonical" href="${origin}${route}"><meta property="og:type" content="website"><meta property="og:site_name" content="AunySillyMe.dev">
<meta property="og:title" content="${escape(title)}"><meta property="og:description" content="${escape(description)}">
<meta property="og:url" content="${origin}${route}"><meta property="og:image" content="${socialImage}">
<meta property="og:image:type" content="image/png"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${escape(socialAlt)}">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:site" content="@AunySillyMe"><meta name="twitter:creator" content="@AunySillyMe">
<meta name="twitter:title" content="${escape(title)}"><meta name="twitter:description" content="${escape(description)}">
<meta name="twitter:image" content="${socialImage}"><meta name="twitter:image:alt" content="${escape(socialAlt)}">
<meta name="theme-color" content="#050806">
<link rel="icon" href="/favicon.ico" sizes="any"><link rel="icon" type="image/png" href="/assets/avatar.png"><link rel="apple-touch-icon" href="/assets/avatar.png">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;600&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/assets/site.css"><link rel="stylesheet" href="/assets/projects-popup.css"><script type="module" src="/assets/site.js"></script><script defer src="/assets/projects-popup.js"></script></head><body>${body}</body></html>`;
}
