const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { CompilerService } = require('../out/services/compiler-service');

async function main() {
    const compiler = new CompilerService();
    const source = [
        '===',
        '{auto-animate}',
        '# Before',
        '===',
        '{transition: "fade"} {auto-animate}',
        '# After',
        '===',
        '{auto-animate} {transition: "zoom"}',
        '# Also animated',
        '===',
        '# Not animated'
    ].join('\n');

    const result = await compiler.compile(source);
    assert.ifError(result.error);

    const sections = [...result.html.matchAll(/<section data-slide-index="(\d+)"([^>]*)>/g)];
    assert.deepStrictEqual(sections.map(match => match[1]), ['0', '1', '2', '3']);
    assert.ok(sections[0][2].includes('data-auto-animate'));
    assert.ok(sections[1][2].includes('data-auto-animate'));
    assert.ok(sections[1][2].includes('data-transition="fade"'));
    assert.ok(sections[2][2].includes('data-auto-animate'));
    assert.ok(sections[2][2].includes('data-transition="zoom"'));
    assert.ok(!sections[3][2].includes('data-auto-animate'));

    const blocks = await compiler.compile([
        '::: {.card; data-id: \'a.b & "c"\'; background: \'blue\'}',
        'Card',
        '::: end',
        ':::: {data-id: "nested"; color: \'red\'}',
        'Nested',
        '::: end'
    ].join('\n'));
    assert.ifError(blocks.error);
    assert.match(blocks.html, /<div class="card" style="background: blue" data-id="a\.b &amp; &quot;c&quot;">/);
    assert.match(blocks.html, /<div style="color: red; display: flex" data-id="nested">/);
    assert.ok(!blocks.html.includes('data-id:'));

    for (const dataId of ["data-id: ''", 'data-id: unquoted', "data-id: 'a'; data-id: 'b'"]) {
        const invalid = await compiler.compile(`::: {${dataId}}\nCard\n::: end`);
        assert.match(invalid.error, /data-id must be a single non-empty quoted value/);
    }

    const examplePath = path.resolve(__dirname, '../examples/sdml/23-auto-animate.slidedeck');
    const exampleSource = fs.readFileSync(examplePath, 'utf8');
    const example = await compiler.compile(exampleSource, undefined, examplePath);
    assert.ifError(example.error);
    const exampleSlides = [...example.html.matchAll(/<section data-slide-index="(\d+)"([^>]*)>/g)];
    assert.ok(exampleSlides.length >= 2);
    assert.ok(exampleSlides.slice(0, 2).every(slide => slide[2].includes('data-auto-animate')));
    assert.strictEqual((example.html.match(/data-id="card"/g) || []).length, 2);
    assert.ok(example.html.includes('background-color: #2563eb'));
    assert.ok(example.html.includes('background-color: #e85d75'));
    assert.ok(example.html.includes('border-radius: 18px'));
    assert.ok(example.html.includes('border-radius: 64px'));

    console.log('Auto-Animate tests passed');
}

main().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
