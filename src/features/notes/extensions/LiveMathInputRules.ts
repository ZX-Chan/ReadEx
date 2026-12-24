import { Extension, InputRule } from '@tiptap/core';

/**
 * MarkText / Typora-style live math input rules for Tiptap v3 Mathematics:
 * - Typing `$E=mc^2$` immediately renders inline KaTeX.
 * - Typing `$$x^2 + y^2 = z^2$$` on a line immediately renders block KaTeX.
 * Avoids matching plain currency like `$5` or `$10 and $20`.
 */
export const LiveMathInputRules = Extension.create({
  name: 'liveMathInputRules',
  priority: 1200,

  addInputRules() {
    const inlineMathType = this.editor.schema.nodes.inlineMath;
    const blockMathType = this.editor.schema.nodes.blockMath;
    const rules: InputRule[] = [];

    if (blockMathType) {
      rules.push(
        new InputRule({
          find: /^\$\$([^$\n]+?)\$\$$/,
          handler: ({ state, range, match }) => {
            const latex = (match[1] ?? '').trim();
            if (!latex) return;
            const { tr } = state;
            const $from = state.doc.resolve(range.from);
            const node = blockMathType.create({ latex });
            const isFullBlock =
              $from.depth > 0 &&
              $from.parent.isTextblock &&
              range.from === $from.start() &&
              range.to === $from.end();
            const canReplaceBlock =
              isFullBlock &&
              $from.node(-1).canReplaceWith($from.index(-1), $from.indexAfter(-1), blockMathType);
            const replaceRange = canReplaceBlock
              ? { from: $from.before(), to: $from.after() }
              : range;
            tr.replaceWith(replaceRange.from, replaceRange.to, node);
          },
        }),
      );
    }

    if (inlineMathType) {
      rules.push(
        new InputRule({
          // Requires non-whitespace right after opening $ and right before closing $,
          // ignores $$...$$, and avoids pure numeric currency like "$10$".
          find: /(?<!\$)\$([^\s$](?:[^$\n]*?[^\s$])?)\$(?!\$)$/,
          handler: ({ state, range, match }) => {
            const latex = (match[1] ?? '').trim();
            if (!latex) return;
            // Skip plain numbers (e.g., currency ranges).
            if (/^\d+(?:[.,]\d+)?$/.test(latex)) return;
            const { tr } = state;
            tr.replaceWith(range.from, range.to, inlineMathType.create({ latex }));
          },
        }),
      );
    }

    return rules;
  },
});
