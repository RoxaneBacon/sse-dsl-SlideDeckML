const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { CompilerService } = require('../out/services/compiler-service');
const { cardStyles } = require('../out/generator/card-styles');

async function main() {
    const compiler = new CompilerService();
    const examplePath = path.resolve(__dirname, '../examples/sdml/24-cards.slidedeck');
    let result = await compiler.compile(fs.readFileSync(examplePath, 'utf8'), undefined, examplePath);
    assert.ifError(result.error);
    assert.strictEqual(result.slideCount, 6);
    for (const name of ['sd-card', 'sd-card--accent', 'sd-card--outline', 'sd-card--glass']) {
        assert.ok(result.html.includes(name), `Missing card ${name}`);
    }
    assert.ok(result.html.includes(cardStyles));
    assert.strictEqual((result.html.match(/data-id="idea"/g) || []).length, 2);

    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'slidedeck-cards-'));
    try {
        const deck = path.join(dir, 'talk.slidedeck');
        const css = '.reveal .sd-card { --sd-card-radius: 2em; }';
        fs.writeFileSync(path.join(dir, 'custom.css'), css);
        const source = '{\nauthor: "A"\ntitle: "T"\ncss: "@file:custom.css"\n}\n===\n::: {.sd-card}\nHello\n::: end';
        result = await compiler.compile(source, undefined, deck);
        assert.ifError(result.error);
        assert.ok(result.html.indexOf(css) > result.html.indexOf(cardStyles));
        assert.strictEqual(result.cssFilePath, path.join(dir, 'custom.css'));
        result = await compiler.compile(source);
        assert.match(result.error, /Save the presentation/);
        result = await compiler.compile(source.replace('custom.css', 'missing.css'), undefined, deck);
        assert.match(result.error, /Cannot read CSS file/);
        result = await compiler.compile(source.replace('custom.css', '/absolute.css'), undefined, deck);
        assert.match(result.error, /relative/);

        fs.mkdirSync(path.join(dir, 'templates'));
        fs.writeFileSync(path.join(dir, 'templates', 'custom.css'), '.reveal .sd-card { color: teal; }');
        fs.writeFileSync(path.join(dir, 'templates', 'header.sdml'),
            '@template\n{\nauthor: "A"\ncss: "@file:custom.css"\n}');
        const imported = '@import "templates/header.sdml"\n{\ntitle: "T"\n}\n===\n# Slide';
        result = await compiler.compile(imported, undefined, deck);
        assert.ifError(result.error);
        assert.ok(result.html.includes('.reveal .sd-card { color: teal; }'));
        result = await compiler.compile(imported.replace('title: "T"', 'title: "T"\ncss: "@file:custom.css"'), undefined, deck);
        assert.ifError(result.error);
        assert.ok(result.html.includes(css));
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
    console.log('Card style tests passed');
}

main().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
