// The client's one entry. Both stylesheets are global imports so the chrome reaches every
// component's markup (svelte/INVARIANTS §Styling).
import './files';
import { mount } from 'svelte';
import '@quillmark/svelte/preset';
import './main.css';
import App from './App.svelte';

const target = document.getElementById('app');
if (!target) throw new Error('quillmark: #app mount point missing from index.html');

mount(App, { target });
