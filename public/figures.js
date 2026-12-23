// Figure animate di Hairline: <div data-figure="riffle" data-label="...">
import * as hairline from '/vendor/hairline.js';

for (const el of document.querySelectorAll('[data-figure]')) {
  hairline[el.dataset.figure]?.(el, { label: el.dataset.label, theme: 'light', intensity: 0.7 });
}
