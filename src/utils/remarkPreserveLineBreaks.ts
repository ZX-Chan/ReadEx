/**
 * Remark plugin that turns single soft newlines inside prose into hard <br> breaks,
 * while strictly leaving code blocks, inline code, math blocks, inline math,
 * tables, and raw HTML untouched.
 */
export function remarkPreserveLineBreaks() {
  return (tree: any) => {
    const transformChildren = (node: any, parentType: string) => {
      if (!node || !Array.isArray(node.children)) return;
      if (
        node.type === 'code' ||
        node.type === 'inlineCode' ||
        node.type === 'math' ||
        node.type === 'inlineMath' ||
        node.type === 'tableCell' ||
        node.type === 'html'
      ) {
        return;
      }

      const nextChildren: any[] = [];
      let changed = false;

      for (const child of node.children) {
        if (
          child &&
          child.type === 'text' &&
          typeof child.value === 'string' &&
          child.value.includes('\n') &&
          parentType !== 'tableRow'
        ) {
          changed = true;
          const parts = child.value.replace(/\r\n/g, '\n').split('\n');
          parts.forEach((part: string, idx: number) => {
            if (part.length > 0) {
              nextChildren.push({ ...child, value: part });
            }
            if (idx < parts.length - 1) {
              nextChildren.push({ type: 'break' });
            }
          });
        } else {
          transformChildren(child, node.type);
          nextChildren.push(child);
        }
      }

      if (changed) {
        node.children = nextChildren;
      }
    };

    transformChildren(tree, '');
  };
}
