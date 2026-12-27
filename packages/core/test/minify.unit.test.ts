import { expect, test } from 'vite-plus/test';
import { parseSync } from 'vite-plus';
import { minifyMarkup, minifyShader, minifyTemplates } from '../../../tools/minify.ts';

test('drops comments, spaces, needless zeros and trailing commas', () => {
  expect(minifyShader('// Note\nconst A = vec2f( 0.50, 1.0, /* x */ );\nconst B = 1 - -0.5;')).toBe(
    'const A=vec2f(.5,1.);const B=1- -.5;',
  );
});

test('shortens names inside functions only', () => {
  const code = `struct Mark { size: f32 }
    fn area(mark: Mark, size: f32) -> f32 { let total = mark.size * size; return total; }`;
  expect(minifyShader(code)).toBe(
    'struct Mark{size:f32}fn area(a:Mark,b:f32)->f32{let c=a.size*b;return c;}',
  );
});

test('leaves attributes and names that are in use alone', () => {
  const code = '@fragment fn paint(@builtin(position) position: vec4f) -> f32 { return a.x + position.x; }';
  expect(minifyShader(code)).toBe('@fragment fn paint(@builtin(position)b:vec4f)->f32{return a.x+b.x;}');
  expect(minifyShader('fn f(bar: f32) -> f32 { var i = 0u; i++; return bar(1) + +bar; }')).toBe(
    'fn f(a:f32)->f32{var b=0u;b++;return bar(1)+ +a;}',
  );
});

test('markup keeps the spaces that mean something', () => {
  const css = `
    /* Note */
    :host(:dir(rtl)) .a > b { inset: calc(1px + 2px) 0; color: red; }`;
  expect(minifyMarkup(css)).toBe(' :host(:dir(rtl)) .a>b{inset:calc(1px + 2px) 0;color:red}');
});

test('only touches marked templates, however deep they are nested', () => {
  const code = `const a = /* html */ \`<p>  \${b ? \`x: \${y},  z\` : \`\`}  </p>  \${/* css */ \`c: d;  \`}\`; const e = \`f: g\`;`;
  expect(minifyTemplates(code, parseSync('a.ts', code).program)).toBe(
    'const a = /* html */ `<p>${b ? `x: ${y},  z` : ``} </p>${/* css */ `c:d;`}`; const e = `f: g`;',
  );
});
