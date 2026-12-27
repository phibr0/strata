import type { Theme } from 'vitepress';
import DefaultTheme from 'vitepress/theme';
import Comparison from './Comparison.vue';
import Editor from './Editor.vue';
import Example from './Example.vue';
import Home from './Home.vue';
import StressTests from './StressTests.vue';
import './style.css';

export default {
  extends: DefaultTheme,
  enhanceApp({ app }) {
    app.component('Comparison', Comparison);
    app.component('Example', Example);
    app.component('Editor', Editor);
    app.component('Home', Home);
    app.component('StressTests', StressTests);
  },
} satisfies Theme;
