/** Runs WebGPU on the CPU, for machines without a graphics card and for identical pixels everywhere. */
export const SOFTWARE_GPU = [
  '--enable-unsafe-webgpu',
  '--use-webgpu-adapter=swiftshader',
  // Without all three, Chromium on Linux draws with WebGPU but leaves the canvas empty.
  ...(process.platform === 'linux'
    ? ['--enable-features=Vulkan', '--use-vulkan=swiftshader', '--use-angle=swiftshader']
    : []),
];
