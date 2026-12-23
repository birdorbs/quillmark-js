import '@fontsource-variable/inter';
import { mount } from 'svelte';
import App from '../tiles/App.svelte';

mount(App, { target: document.getElementById('app')!, props: { solo: true } });
