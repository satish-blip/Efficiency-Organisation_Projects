import type { Case } from './model.ts';
import { sheetPayload } from './io.ts';

/** A self-contained page for one panellist. The questions travel as data, never as markup or script. */
export function sheetHtml(c: Case, round: 1 | 2, code: { js: string; css: string; jsHash: string; cssHash: string }): string {
  const data = JSON.stringify(sheetPayload(c, round)).replaceAll('<', '\\u003c').replaceAll('\u2028', '\\u2028').replaceAll('\u2029', '\\u2029');
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src '${code.jsHash}'; style-src '${code.cssHash}'; base-uri 'none'; form-action 'none'">
<title>Panel questions</title><style>${code.css}</style></head>
<body><main><h1 id="title"></h1><p id="round"></p>
<div class="how"><p>Give three numbers for each question. You think there is a 1-in-20 chance the answer is below <b>low</b>, and a 1-in-20 chance it is above <b>high</b>. It is equally likely to be either side of <b>middle</b>.</p>
<p>Please do not look anything up. The point is to see how well your ranges hold, not what you remember. A wide range is an honest answer. Leave a question blank if you have no view.</p></div>
<label for="name">Your name</label><input id="name" autocomplete="name"><div id="questions"></div>
<p><button type="button" id="send">Save my answers</button><span id="saved" role="status"></span></p><p id="note" role="status"></p></main>
<script type="application/json" id="pack">${data}</script><script>${code.js}</script></body></html>
`;
}
