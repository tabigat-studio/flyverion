export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K, className = '', children: Array<Node | string> = [],
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.append(...children);
  return node;
}

export function button(label: string, onClick: () => void, className = ''): HTMLButtonElement {
  const b = el('button', className, [label]);
  b.type = 'button';
  b.addEventListener('click', () => {
    onClick();
    b.blur();
  });
  return b;
}
