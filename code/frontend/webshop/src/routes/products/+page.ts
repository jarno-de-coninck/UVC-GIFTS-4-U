import { redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';

/** The overview of all gifts is on the homepage, so `/products` opens that one (US-WS-20 AC2). */
export function load() {
  redirect(307, resolve('/'));
}
