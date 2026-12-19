import * as crypto from 'crypto';
import { findNodeForProperty, streamAllContents } from 'langium';
import { NodeFileSystem } from 'langium/node';
import { isEditor, isNestedStyledElement, isOutput, isPresentation, isStyledElement } from '../language/generated/ast';
import { createSlideDeckServices } from '../language/slide-deck-module';

const services = createSlideDeckServices(NodeFileSystem).SlideDeck;

export interface SlideDuplication {
    start: number;
    end: number;
    replacement: string;
    affectsAdjacentAnimation: boolean;
}

export function duplicateSlide(source: string, index: number, animate: boolean, newline: string): SlideDuplication {
    const parsed = services.parser.LangiumParser.parse(source);
    if (parsed.lexerErrors.length || parsed.parserErrors.length) {
        throw new Error('Cannot duplicate a slide while the source contains syntax errors.');
    }
    if (!isPresentation(parsed.value)) throw new Error('Cannot locate the presentation source.');
    const slides = parsed.value.slides?.slides || [];
    const slide = slides[index];
    const node = slide?.$cstNode;
    if (!node) throw new Error('Cannot locate the selected slide.');

    const separators = services.parser.Lexer.tokenize(source).tokens
        .filter(token => token.tokenType.name === 'SLIDE_SEPARATOR');
    const previous = separators.filter(token => token.startOffset < node.offset).pop();
    const next = separators.find(token => token.startOffset >= node.end);
    const header = parsed.value.metadata?.$cstNode ?? parsed.value.overrides?.$cstNode ??
        parsed.value.template?.$cstNode;
    const start = previous ? previous.startOffset + previous.image.length : header?.end ?? 0;
    const end = next ? next.startOffset : source.length;
    const edits: Array<{ start: number; end: number; text: string }> = [];
    const copyEdits: Array<{ start: number; end: number; text: string }> = [];
    const autoNode = findNodeForProperty(node, 'autoAnimate');
    if (animate) {
        if (!slide.autoAnimate) edits.push({ start: node.offset, end: node.offset, text: `{auto-animate}${newline}` });
        for (const element of streamAllContents(slide)) {
            if (!(isStyledElement(element) || isNestedStyledElement(element))) continue;
            const block = element.$cstNode;
            if (!block) throw new Error('Cannot locate a styled block in the selected slide.');
            if (element.style && /(?:^|[;,])\s*data-id\s*:/.test(element.style.slice(1, -1))) continue;
            let id: string;
            do { id = `sd-auto-${crypto.randomBytes(12).toString('hex')}`; }
            while (source.includes(id) || edits.some(edit => edit.text.includes(id)));
            if (element.style) {
                const styleNode = findNodeForProperty(block, 'style');
                if (!styleNode) throw new Error('Cannot locate the styled block attributes.');
                const body = element.style.slice(1, -1);
                edits.push({ start: styleNode.offset, end: styleNode.end,
                    text: `{${body}${body.trim() && !/[;,]\s*$/.test(body) ? '; ' : ' '}data-id: '${id}'}` });
            } else {
                const opening = /^:{3,4}/.exec(block.text);
                if (!opening) throw new Error('Cannot locate the styled block opening.');
                edits.push({ start: block.offset + opening[0].length, end: block.offset + opening[0].length,
                    text: ` {data-id: '${id}'}` });
            }
        }
    }
    const nodes = streamAllContents(slide).toArray();
    const outputIds = new Map<string, string>();
    for (const output of nodes.filter(isOutput)) {
        if (outputIds.has(output.id)) throw new Error('Cannot duplicate a slide with repeated output IDs.');
        const idNode = output.$cstNode && findNodeForProperty(output.$cstNode, 'id');
        if (!idNode) throw new Error('Cannot locate an output ID in the selected slide.');
        let id: string;
        do { id = `sd-output-${crypto.randomBytes(12).toString('hex')}`; }
        while (source.includes(id) || [...outputIds.values()].includes(id));
        outputIds.set(output.id, id);
        copyEdits.push({ start: idNode.offset, end: idNode.end, text: JSON.stringify(id) });
    }
    for (const editor of nodes.filter(isEditor)) {
        const id = editor.output && outputIds.get(editor.output.$refText);
        if (!id) continue;
        const reference = editor.$cstNode && findNodeForProperty(editor.$cstNode, 'output');
        if (!reference) throw new Error('Cannot locate an editor output reference in the selected slide.');
        copyEdits.push({ start: reference.offset, end: reference.end, text: JSON.stringify(id) });
    }
    if (!animate && autoNode) {
        copyEdits.push({ start: autoNode.offset, end: autoNode.end, text: '' });
    }
    const apply = (changes: typeof edits): string => {
        let result = source.slice(start, end);
        for (const edit of [...changes].sort((a, b) => b.start - a.start)) {
            result = result.slice(0, edit.start - start) + edit.text + result.slice(edit.end - start);
        }
        return result;
    };
    const original = apply(edits);
    let copy = apply([...edits, ...copyEdits]);
    const separator = (original.endsWith('\n') ? '' : newline) + `===${newline}`;
    if (next && !copy.endsWith('\n')) copy += newline;
    return {
        start, end, replacement: original + separator + copy,
        affectsAdjacentAnimation: animate && !slide.autoAnimate &&
            !!(slides[index - 1]?.autoAnimate || slides[index + 1]?.autoAnimate)
    };
}
