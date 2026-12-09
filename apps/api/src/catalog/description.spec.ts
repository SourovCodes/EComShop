import { cleanDescription } from './description.js';

describe('cleanDescription', () => {
  it('keeps the editor’s formatting', () => {
    const html =
      '<h2>Details</h2><p><strong>Bold</strong> and <em>italic</em><br />next line</p>' +
      '<ul><li><p>One</p></li></ul><ol><li><p>Two</p></li></ol><h3>Sizes</h3>' +
      '<table><tbody><tr><th colspan="1" rowspan="1"><p>A</p></th><td colspan="2" rowspan="1"><p>B</p></td></tr></tbody></table>';
    expect(cleanDescription(html)).toBe(html);
  });

  it('removes scripts, styles, event handlers and other tags', () => {
    expect(
      cleanDescription(
        '<p style="color:red" onclick="x()">Hi<script>alert(1)</script><img src=x onerror=alert(1)></p><iframe src="https://evil.example"></iframe><h1>Big</h1>',
      ),
    ).toBe('<p>Hi</p>Big');
  });

  it('keeps http(s) and mailto links, always with rel="noopener nofollow"', () => {
    expect(
      cleanDescription(
        '<p><a href="https://example.ch" target="_blank" rel="opener">a</a><a href="mailto:x@example.ch">b</a></p>',
      ),
    ).toBe(
      '<p><a href="https://example.ch" rel="noopener nofollow">a</a><a href="mailto:x@example.ch" rel="noopener nofollow">b</a></p>',
    );
  });

  it('drops javascript: and data: links but keeps the text', () => {
    expect(
      cleanDescription(
        '<p><a href="javascript:alert(1)">x</a><a href="data:text/html,hi">y</a></p>',
      ),
    ).toBe(
      '<p><a rel="noopener nofollow">x</a><a rel="noopener nofollow">y</a></p>',
    );
  });

  it('turns an empty editor into an empty string', () => {
    expect(cleanDescription('')).toBe('');
    expect(cleanDescription('<p></p>')).toBe('');
    expect(cleanDescription('<p></p><p><br></p>')).toBe('');
    expect(cleanDescription('<p>x</p>')).toBe('<p>x</p>');
  });

  it('puts loose text into a paragraph, as the editor saves it', () => {
    expect(cleanDescription('Tom & Jerry')).toBe('<p>Tom &amp; Jerry</p>');
    expect(cleanDescription('a<br>b')).toBe('<p>a<br />b</p>');
    expect(cleanDescription('<ul><li>x</li></ul>')).toBe('<ul><li>x</li></ul>');
  });
});
