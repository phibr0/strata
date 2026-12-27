/** Shader files arrive as minified text; see tools/minify.ts. */
declare module '*.wgsl' {
  const code: string;
  export default code;
}
