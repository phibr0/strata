declare module 'virtual:library' {
  const library: import('./library.ts').Library<unknown>;
  export default library;
}
