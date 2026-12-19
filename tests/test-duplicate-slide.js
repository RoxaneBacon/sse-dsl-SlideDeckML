const assert = require('assert');
const { duplicateSlide } = require('../out/vscode/duplicate-slide');
const { CompilerService } = require('../out/services/compiler-service');
const fs = require('fs');

function duplicate(source, index, animate, newline = '\n') {
    const edit = duplicateSlide(source, index, animate, newline);
    return { ...edit, source: source.slice(0, edit.start) + edit.replacement + source.slice(edit.end) };
}

async function main() {
    const compiler = new CompilerService();
    const source = [
        '{', 'author: "A"', 'title: "B"', '}', '===', '// slide comment',
        '{transition: "fade"}',
        "::: {.card; data-id: 'existing'; color: red}",
        ':::: {width: 50%}', 'Text', '::: end', '::: end',
        '```js', '===', '```', '===', '# Next'
    ].join('\n');
    const animated = duplicate(source, 0, true);
    assert.strictEqual((animated.source.match(/\/\/ slide comment/g) || []).length, 2);
    assert.strictEqual((animated.source.match(/\{auto-animate\}/g) || []).length, 2);
    assert.strictEqual((animated.source.match(/data-id: 'existing'/g) || []).length, 2);
    const ids = [...animated.source.matchAll(/data-id: '(sd-auto-[a-f0-9]+)'/g)].map(match => match[1]);
    assert.strictEqual(ids.length, 2);
    assert.strictEqual(ids[0], ids[1]);
    const compiled = await compiler.compile(animated.source);
    assert.ifError(compiled.error);
    assert.strictEqual(compiled.slideCount, 3);
    assert.strictEqual((compiled.html.match(/data-auto-animate/g) || []).length, 2);
    assert.strictEqual((compiled.html.match(new RegExp(`data-id="${ids[0]}"`, 'g')) || []).length, 2);

    const plain = duplicate('{auto-animate}\n# First\n===\n# Second', 0, false);
    assert.strictEqual((plain.source.match(/\{auto-animate\}/g) || []).length, 1);
    const plainCompiled = await compiler.compile(plain.source);
    assert.ifError(plainCompiled.error);
    assert.strictEqual(plainCompiled.slideCount, 3);

    const last = duplicate('# One\r\n===\r\n::: \r\nContent\r\n::: end\r\n===\r\n', 1, true, '\r\n');
    assert.ok(!/(?<!\r)\n/.test(last.source));
    assert.strictEqual((last.source.match(/data-id: 'sd-auto-/g) || []).length, 2);
    const lastCompiled = await compiler.compile(last.source);
    assert.ifError(lastCompiled.error);
    assert.strictEqual(lastCompiled.slideCount, 3);

    const sequence = '{auto-animate}\n# First\n===\n# Second\n===\n# Third';
    assert.strictEqual(duplicateSlide(sequence, 1, true, '\n').affectsAdjacentAnimation, true);
    assert.strictEqual(duplicateSlide(sequence, 1, false, '\n').affectsAdjacentAnimation, false);
    assert.strictEqual(duplicateSlide('# First\n===\n{auto-animate}\n# Second', 0, true, '\n').affectsAdjacentAnimation, true);
    const editorSource = ',,,ide javascript\n```js\nconsole.log(1)\n```\noutput: "result"\n,,,\noutput: "result"';
    const editorCopy = duplicate(editorSource, 0, false).source;
    const renamed = editorCopy.match(/output: "(sd-output-[a-f0-9]+)"/);
    assert.ok(renamed);
    assert.strictEqual(editorCopy.split(`output: "${renamed[1]}"`).length - 1, 2);
    const editorCompiled = await compiler.compile(editorCopy);
    assert.ifError(editorCompiled.error);
    assert.ok(editorCompiled.html.includes(`data-output-id="${renamed[1]}"`));
    assert.strictEqual((editorCompiled.html.match(new RegExp(`id="${renamed[1]}"`, 'g')) || []).length, 2);
    const external = 'output: "shared"\n===\n,,,ide javascript\n```js\n1\n```\noutput: "shared"\n,,,';
    const externalCopy = duplicate(external, 1, false).source;
    assert.strictEqual((externalCopy.match(/output: "shared"/g) || []).length, 3);
    assert.throws(() => duplicateSlide('::: {color: red}', 0, true, '\n'), /syntax errors/);
    assert.throws(() => duplicateSlide('# Slide', 3, true, '\n'), /selected slide/);
    if (process.env.SLIDEDECK_ANIMATION_TEST_HTML) {
        const card = "::: {width: '200px'; height: '100px'; background-color: '#2563eb'; border-radius: '10px'}\nCard\n::: end";
        const result = duplicate(card, 0, true);
        const boundary = result.source.indexOf('\n===\n');
        const changed = result.source.slice(0, boundary) + result.source.slice(boundary)
            .replace("width: '200px'", "width: '500px'")
            .replace("background-color: '#2563eb'", "background-color: '#e85d75'")
            .replace("border-radius: '10px'", "border-radius: '50px'");
        const presentation = await compiler.compile(changed);
        assert.ifError(presentation.error);
        fs.writeFileSync(process.env.SLIDEDECK_ANIMATION_TEST_HTML, presentation.html);
    }
    console.log('Slide duplication tests passed');
}

main().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
