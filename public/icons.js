import {lucideShapes} from './assets/ui/lucide-icons.js';
// Vendored, pinned Lucide shapes. Full ISC/Feather MIT notices are shipped in
// assets/ui/lucide/LICENSE; no network or icon-library runtime is required.
export function fillIcons(root=document) {
  for(const node of root.querySelectorAll('[data-icon]')) {
    const shape=lucideShapes[node.dataset.icon];
    if(shape&&!node.childElementCount)node.innerHTML='<svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">'+shape+'</svg>';
  }
}
