// The tool's address before it became the front page, still linked from outside the
// repository; the flags ride along, since a reported link reproduces its document by them.
import { redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import type { PageLoad } from './$types';

export const load: PageLoad = ({ url }) => {
	redirect(308, `${resolve('/')}${url.search}`);
};
